import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { COLORS, RADII, SPACING } from '@/theme';

export type SystemNoticeKind = 'success' | 'error' | 'warning' | 'info';

export interface SystemNotice {
  id: string;
  kind: SystemNoticeKind;
  title?: string;
  message: string;
}

interface SystemNoticeBannerProps {
  notice: SystemNotice | null;
  onDismiss: () => void;
}

const PALETTE: Record<
  SystemNoticeKind,
  { bg: string; border: string; titleColor: string; textColor: string; badge: string }
> = {
  success: {
    bg: COLORS.successBg,
    border: '#A7F3D0',
    titleColor: '#065F46',
    textColor: '#047857',
    badge: '✓',
  },
  error: {
    bg: COLORS.dangerBg,
    border: '#FECACA',
    titleColor: '#991B1B',
    textColor: '#B91C1C',
    badge: '!',
  },
  warning: {
    bg: COLORS.amberBg,
    border: COLORS.amberBorder,
    titleColor: COLORS.amberText,
    textColor: '#78350F',
    badge: '⚠',
  },
  info: {
    bg: COLORS.skySoft,
    border: '#BAE6FD',
    titleColor: COLORS.sky,
    textColor: '#0C4A6E',
    badge: 'i',
  },
};

export const SystemNoticeBanner: React.FC<SystemNoticeBannerProps> = ({ notice, onDismiss }) => {
  const { t } = useTranslation();
  if (!notice) return null;
  const style = PALETTE[notice.kind];

  return (
    <View
      accessibilityRole="alert"
      style={[styles.container, { backgroundColor: style.bg, borderColor: style.border }]}
    >
      <View style={[styles.badge, { borderColor: style.border }]}>
        <Text style={[styles.badgeText, { color: style.titleColor }]}>{style.badge}</Text>
      </View>
      <View style={styles.body}>
        {notice.title ? (
          <Text style={[styles.title, { color: style.titleColor }]}>{notice.title}</Text>
        ) : null}
        <Text style={[styles.message, { color: style.textColor }]}>{notice.message}</Text>
      </View>
      <Pressable onPress={onDismiss} hitSlop={8} accessibilityLabel={t('common.dismissNotice')}>
        <Text style={[styles.close, { color: style.titleColor }]}>✕</Text>
      </Pressable>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    marginHorizontal: SPACING.md,
    marginTop: SPACING.sm,
    marginBottom: SPACING.xs,
    borderRadius: RADII.lg,
    borderWidth: 1,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm + 2,
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: SPACING.sm,
  },
  badge: {
    width: 22,
    height: 22,
    borderRadius: RADII.pill,
    borderWidth: 1,
    backgroundColor: COLORS.white,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 1,
  },
  badgeText: {
    fontSize: 12,
    fontWeight: '800',
  },
  body: {
    flex: 1,
    gap: 2,
  },
  title: {
    fontSize: 12.5,
    fontWeight: '700',
  },
  message: {
    fontSize: 12,
    lineHeight: 17,
    fontWeight: '500',
  },
  close: {
    fontSize: 14,
    fontWeight: '700',
    paddingHorizontal: 4,
  },
});

