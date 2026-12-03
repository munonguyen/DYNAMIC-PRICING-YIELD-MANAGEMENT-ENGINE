import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import type { IoniconName } from '@/constants/navigation';
import { COLORS, RADII, SHADOWS, SPACING } from '@/theme';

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
  { bg: string; border: string; titleColor: string; textColor: string; icon: IoniconName }
> = {
  success: {
    bg: COLORS.successBg,
    border: '#A7F3D0',
    titleColor: '#065F46',
    textColor: '#047857',
    icon: 'checkmark-circle',
  },
  error: {
    bg: COLORS.dangerBg,
    border: '#FECACA',
    titleColor: '#991B1B',
    textColor: '#B91C1C',
    icon: 'alert-circle',
  },
  warning: {
    bg: COLORS.amberBg,
    border: COLORS.amberBorder,
    titleColor: COLORS.amberText,
    textColor: '#78350F',
    icon: 'warning',
  },
  info: {
    bg: COLORS.skySoft,
    border: '#BAE6FD',
    titleColor: COLORS.sky,
    textColor: '#0C4A6E',
    icon: 'information-circle',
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
      <Ionicons name={style.icon} size={20} color={style.titleColor} style={{ marginTop: 1 }} />
      <View style={styles.body}>
        {notice.title ? (
          <Text style={[styles.title, { color: style.titleColor }]}>{notice.title}</Text>
        ) : null}
        <Text style={[styles.message, { color: style.textColor }]}>{notice.message}</Text>
      </View>
      <Pressable onPress={onDismiss} hitSlop={10} accessibilityLabel={t('common.dismissNotice')}>
        <Ionicons name="close" size={18} color={style.titleColor} />
      </Pressable>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: SPACING.sm + 2,
    marginHorizontal: SPACING.lg,
    marginTop: SPACING.sm,
    paddingHorizontal: SPACING.md + 2,
    paddingVertical: SPACING.sm + 3,
    borderRadius: RADII.lg,
    borderWidth: 1,
    ...(SHADOWS.soft as object),
  },
  body: {
    flex: 1,
    gap: 2,
  },
  title: {
    fontSize: 12.5,
    fontWeight: '800',
  },
  message: {
    fontSize: 12,
    lineHeight: 17,
    fontWeight: '500',
  },
});
