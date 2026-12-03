import React, { useEffect, useRef, useState } from 'react';
import {
  Animated,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
  type LayoutChangeEvent,
} from 'react-native';
import { BlurView } from 'expo-blur';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { MobileTabId, RoleCode } from '@/types/domain';
import { getMobileTabsForRole } from '@/constants/navigation';
import { triggerHaptic } from '@/components/common/MotionPrimitives';
import { COLORS, RADII, SPACING } from '@/theme';

interface MobileTabBarProps {
  activeTab: MobileTabId;
  activeRole: RoleCode;
  isAuthenticated: boolean;
  unreadNotificationCount?: number;
  onSelectTab: (tab: MobileTabId) => void;
}

export const MobileTabBar: React.FC<MobileTabBarProps> = ({
  activeTab,
  activeRole,
  isAuthenticated,
  unreadNotificationCount = 0,
  onSelectTab,
}) => {
  const { t } = useTranslation();
  const tabs = getMobileTabsForRole(activeRole, isAuthenticated);
  const activeIndex = Math.max(
    0,
    tabs.findIndex((tb) => tb.id === activeTab)
  );

  const [barWidth, setBarWidth] = useState(0);
  const slideAnim = useRef(new Animated.Value(activeIndex)).current;
  const popAnim = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    Animated.spring(slideAnim, {
      toValue: activeIndex,
      damping: 19,
      stiffness: 240,
      mass: 0.75,
      useNativeDriver: true,
    }).start();

    popAnim.setValue(0.86);
    Animated.spring(popAnim, {
      toValue: 1,
      damping: 12,
      stiffness: 280,
      mass: 0.6,
      useNativeDriver: true,
    }).start();
  }, [activeIndex, popAnim, slideAnim]);

  const onLayoutRow = (e: LayoutChangeEvent) => {
    setBarWidth(e.nativeEvent.layout.width);
  };

  const tabCount = Math.max(1, tabs.length);
  const slotWidth = barWidth > 0 ? barWidth / tabCount : 0;
  const pillWidth = Math.min(54, Math.max(42, slotWidth - 18));

  const pillTranslateX =
    slotWidth > 0
      ? slideAnim.interpolate({
        inputRange: tabs.map((_, idx) => idx),
        outputRange: tabs.map((_, idx) => idx * slotWidth + (slotWidth - pillWidth) / 2),
      })
      : 0;

  const ContainerBg = Platform.OS === 'ios' ? BlurView : View;
  const blurProps = Platform.OS === 'ios' ? ({ intensity: 88, tint: 'light' as const }) : {};

  return (
    <ContainerBg {...blurProps} style={styles.blurShell}>
      <SafeAreaView edges={['bottom']} style={styles.safeWrap}>
        <View style={styles.row} onLayout={onLayoutRow}>
          {slotWidth > 0 ? (
            <Animated.View
              pointerEvents="none"
              style={[
                styles.slidingCapsule,
                {
                  width: pillWidth,
                  transform: [{ translateX: pillTranslateX }],
                },
              ]}
            >
              <LinearGradient
                colors={['#1F5B3D', '#123623']}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={StyleSheet.absoluteFill}
              />
            </Animated.View>
          ) : null}

          {tabs.map((tab) => {
            const active = tab.id === activeTab;
            const showBadge =
              tab.id === 'account' && isAuthenticated && unreadNotificationCount > 0;
            return (
              <Pressable
                key={tab.id}
                onPress={() => {
                  if (tab.id !== activeTab) {
                    triggerHaptic('selection');
                  }
                  onSelectTab(tab.id);
                }}
                style={styles.tabItem}
              >
                <Animated.View
                  style={[
                    styles.iconWrap,
                    active && { transform: [{ scale: popAnim }] },
                  ]}
                >
                  <Ionicons
                    name={active ? tab.activeIcon : tab.icon}
                    size={19}
                    color={active ? COLORS.mint : COLORS.muted}
                  />
                  {showBadge ? (
                    <View style={styles.badgeDot}>
                      <Text style={styles.badgeText}>
                        {unreadNotificationCount > 9 ? '9+' : unreadNotificationCount}
                      </Text>
                    </View>
                  ) : null}
                </Animated.View>
                <Text style={[styles.label, active && styles.labelActive]} numberOfLines={1}>
                  {t(tab.labelKey)}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </SafeAreaView>
    </ContainerBg>
  );
};

const styles = StyleSheet.create({
  blurShell: {
    backgroundColor: Platform.OS === 'ios' ? 'rgba(255,255,255,0.86)' : COLORS.white,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: 'rgba(226, 232, 240, 0.9)',
    ...Platform.select({
      ios: {
        shadowColor: '#0F172A',
        shadowOffset: { width: 0, height: -6 },
        shadowOpacity: 0.05,
        shadowRadius: 16,
      },
      android: { elevation: 14 },
    }),
  },
  safeWrap: {
    backgroundColor: 'transparent',
  },
  row: {
    position: 'relative',
    flexDirection: 'row',
    alignItems: 'center',
    paddingTop: SPACING.xs + 3,
    paddingBottom: SPACING.xs,
  },
  slidingCapsule: {
    position: 'absolute',
    top: SPACING.xs + 3,
    left: 0,
    height: 30,
    borderRadius: RADII.pill,
    overflow: 'hidden',
  },
  tabItem: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
    minHeight: 49,
  },
  iconWrap: {
    position: 'relative',
    minWidth: 46,
    height: 30,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeDot: {
    position: 'absolute',
    top: -2,
    right: 4,
    minWidth: 15,
    height: 15,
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
    fontSize: 8.5,
    fontWeight: '800',
  },
  label: {
    fontSize: 10.5,
    fontWeight: '600',
    color: COLORS.muted,
    letterSpacing: -0.1,
  },
  labelActive: {
    color: COLORS.forest,
    fontWeight: '800',
  },
});
