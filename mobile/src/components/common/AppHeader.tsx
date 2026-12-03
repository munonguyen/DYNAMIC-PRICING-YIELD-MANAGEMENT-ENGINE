import React from 'react';
import { Platform, StyleSheet, Text, View } from 'react-native';
import { BlurView } from 'expo-blur';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import type { RoleCode } from '@/types/domain';
import { getCurrentMobileLanguage, setMobileLanguage } from '@/i18n';
import { ArenaPulseLogo } from '@/components/common/ArenaPulseLogo';
import { SpringPressable } from '@/components/common/MotionPrimitives';
import { COLORS, RADII, SPACING, TYPOGRAPHY } from '@/theme';

interface AppHeaderProps {
  title?: string;
  subtitle?: string;
  activeRole: RoleCode;
  userName?: string | null;
  isAuthenticated: boolean;
  unreadChatCount: number;
  unreadNotificationCount?: number;
  onOpenChat: () => void;
  onOpenNotifications?: () => void;
  onOpenAuth: () => void;
  onPressBrand?: () => void;
  onBack?: () => void;
}

export const AppHeader: React.FC<AppHeaderProps> = ({
  title = 'ArenaPulse',
  activeRole,
  userName,
  isAuthenticated,
  unreadChatCount,
  unreadNotificationCount = 0,
  onOpenChat,
  onOpenNotifications,
  onOpenAuth,
  onPressBrand,
  onBack,
}) => {
  const { t, i18n } = useTranslation();
  const currentLang = (i18n.resolvedLanguage || getCurrentMobileLanguage()).startsWith('en')
    ? 'en'
    : 'vi';
  const initial = (userName || 'U').trim().charAt(0).toUpperCase();

  const HeaderShell = Platform.OS === 'ios' ? BlurView : View;
  const blurProps = Platform.OS === 'ios' ? ({ intensity: 90, tint: 'light' as const }) : {};

  return (
    <HeaderShell {...blurProps} style={styles.container}>
      <View style={styles.leftRow}>
        {onBack ? (
          <SpringPressable
            onPress={onBack}
            haptic="light"
            style={styles.iconCircle}
            hitSlop={8}
            accessibilityLabel={t('common.back')}
          >
            <Ionicons name="arrow-back" size={18} color={COLORS.ink} />
          </SpringPressable>
        ) : (
          <SpringPressable onPress={onPressBrand} haptic="selection" style={styles.brandRow}>
            <ArenaPulseLogo variant="dark" size="sm" showWordmark />
          </SpringPressable>
        )}

        {onBack ? (
          <Text style={styles.pageTitle} numberOfLines={1}>
            {title}
          </Text>
        ) : null}
      </View>

      <View style={styles.rightRow}>
        {/* Single-tap compact language pill (saves horizontal space on 375pt screens) */}
        <SpringPressable
          onPress={() => void setMobileLanguage(currentLang === 'vi' ? 'en' : 'vi')}
          haptic="selection"
          style={styles.langChip}
          hitSlop={6}
        >
          <Ionicons name="globe-outline" size={13} color={COLORS.forest} />
          <Text style={styles.langChipText}>{currentLang.toUpperCase()}</Text>
        </SpringPressable>

        {onOpenNotifications ? (
          <SpringPressable
            onPress={onOpenNotifications}
            haptic="selection"
            style={styles.iconCircle}
            hitSlop={6}
          >
            <Ionicons name="notifications-outline" size={18} color={COLORS.ink} />
            {isAuthenticated && unreadNotificationCount > 0 ? (
              <View style={styles.badge}>
                <Text style={styles.badgeText}>
                  {unreadNotificationCount > 9 ? '9+' : unreadNotificationCount}
                </Text>
              </View>
            ) : null}
          </SpringPressable>
        ) : null}

        <SpringPressable
          onPress={onOpenChat}
          haptic="selection"
          style={styles.iconCircle}
          hitSlop={6}
        >
          <Ionicons name="chatbubble-ellipses-outline" size={18} color={COLORS.ink} />
          {isAuthenticated && unreadChatCount > 0 ? (
            <View style={styles.badge}>
              <Text style={styles.badgeText}>
                {unreadChatCount > 9 ? '9+' : unreadChatCount}
              </Text>
            </View>
          ) : null}
        </SpringPressable>

        <SpringPressable
          onPress={onOpenAuth}
          haptic="light"
          style={isAuthenticated ? styles.avatarTrigger : styles.loginPillWrap}
        >
          {isAuthenticated ? (
            <View style={styles.avatarOuter}>
              <LinearGradient colors={['#1F5B3D', '#113522']} style={styles.avatarCircle}>
                <Text style={styles.avatarText}>{initial}</Text>
              </LinearGradient>
              {activeRole !== 'USER' ? <View style={styles.roleIndicatorDot} /> : null}
            </View>
          ) : (
            <LinearGradient
              colors={['#1F5B3D', '#113522']}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={styles.loginPill}
            >
              <Text style={styles.loginPillText}>{t('header.login')}</Text>
            </LinearGradient>
          )}
        </SpringPressable>
      </View>
    </HeaderShell>
  );
};

const styles = StyleSheet.create({
  container: {
    height: 54,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: Platform.OS === 'ios' ? 'rgba(255,255,255,0.92)' : COLORS.white,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: COLORS.border,
    paddingHorizontal: SPACING.lg,
  },
  leftRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm + 2,
    flexShrink: 1,
  },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
  },
  brandMark: {
    width: 32,
    height: 32,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
    overflow: 'hidden',
  },
  courtFrame: {
    position: 'absolute',
    top: 3.5,
    left: 3.5,
    right: 3.5,
    bottom: 3.5,
    borderRadius: 6.5,
    borderWidth: 1,
    borderColor: 'rgba(231, 247, 212, 0.34)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  courtNet: {
    width: '100%',
    height: 1,
    backgroundColor: 'rgba(231, 247, 212, 0.26)',
  },
  brandLetter: {
    color: COLORS.mint,
    fontSize: 14.5,
    fontWeight: '900',
    letterSpacing: -0.4,
  },
  brandTitle: {
    fontSize: 17.5,
    fontWeight: '800',
    color: COLORS.forestDark,
    letterSpacing: -0.45,
  },
  pageTitle: {
    ...TYPOGRAPHY.sectionTitle,
    color: COLORS.ink,
    flexShrink: 1,
  },
  rightRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  langChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    height: 34,
    paddingHorizontal: 9,
    borderRadius: RADII.pill,
    backgroundColor: COLORS.surfaceSoft,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  langChipText: {
    fontSize: 11,
    fontWeight: '800',
    color: COLORS.forest,
  },
  iconCircle: {
    position: 'relative',
    width: 34,
    height: 34,
    borderRadius: RADII.pill,
    backgroundColor: COLORS.surfaceSoft,
    borderWidth: 1,
    borderColor: COLORS.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badge: {
    position: 'absolute',
    top: -3,
    right: -3,
    minWidth: 16,
    height: 16,
    paddingHorizontal: 3,
    borderRadius: RADII.pill,
    backgroundColor: COLORS.coral,
    borderWidth: 1.5,
    borderColor: COLORS.white,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: {
    color: COLORS.white,
    fontSize: 9,
    fontWeight: '800',
  },
  avatarTrigger: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarOuter: {
    position: 'relative',
  },
  avatarCircle: {
    width: 34,
    height: 34,
    borderRadius: RADII.pill,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  avatarText: {
    color: COLORS.mint,
    fontSize: 13,
    fontWeight: '800',
  },
  roleIndicatorDot: {
    position: 'absolute',
    bottom: -1,
    right: -1,
    width: 10,
    height: 10,
    borderRadius: 99,
    backgroundColor: COLORS.coral,
    borderWidth: 1.5,
    borderColor: COLORS.white,
  },
  loginPillWrap: {
    borderRadius: RADII.pill,
    overflow: 'hidden',
  },
  loginPill: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 12,
    height: 34,
    borderRadius: RADII.pill,
  },
  loginPillText: {
    color: COLORS.mint,
    fontSize: 12,
    fontWeight: '700',
  },
});
