import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import type { IoniconName } from '@/constants/navigation';
import { SpringPressable } from '@/components/common/MotionPrimitives';
import { COLORS, RADII, SHADOWS, SPACING } from '@/theme';

interface PrimaryButtonProps {
  label: string;
  onPress: () => void;
  variant?: 'forest' | 'outline' | 'ink' | 'coral' | 'danger' | 'mint';
  icon?: IoniconName;
  trailingIcon?: IoniconName;
  disabled?: boolean;
  compact?: boolean;
}

const GRADIENTS: Record<
  Exclude<NonNullable<PrimaryButtonProps['variant']>, 'outline'>,
  readonly [string, string]
> = {
  forest: ['#1F5B3D', '#113522'],
  coral: ['#EA633E', '#C74220'],
  ink: ['#1E293B', '#0F172A'],
  danger: ['#EF4444', '#B91C1C'],
  mint: ['#F0FCE2', '#D6F0B7'],
};

export const PrimaryButton: React.FC<PrimaryButtonProps> = ({
  label,
  onPress,
  variant = 'forest',
  icon,
  trailingIcon,
  disabled = false,
  compact = false,
}) => {
  const isOutline = variant === 'outline';
  const isMint = variant === 'mint';

  const textColor = isOutline
    ? COLORS.ink
    : isMint
      ? COLORS.mintInk
      : variant === 'forest'
        ? COLORS.mint
        : COLORS.white;

  const content = (
    <View style={styles.row}>
      {icon ? <Ionicons name={icon} size={compact ? 14 : 16} color={textColor} /> : null}
      <Text
        style={[styles.label, compact && styles.labelCompact, { color: textColor }]}
        numberOfLines={1}
      >
        {label}
      </Text>
      {trailingIcon ? (
        <Ionicons name={trailingIcon} size={compact ? 14 : 16} color={textColor} />
      ) : null}
    </View>
  );

  if (isOutline) {
    return (
      <SpringPressable
        onPress={onPress}
        disabled={disabled}
        haptic="light"
        scaleTo={0.97}
        style={[
          styles.base,
          compact ? styles.compact : styles.regular,
          styles.outlineBg,
          disabled && styles.disabled,
        ]}
      >
        {content}
      </SpringPressable>
    );
  }

  return (
    <SpringPressable
      onPress={onPress}
      disabled={disabled}
      haptic="medium"
      scaleTo={0.968}
      style={[styles.shadowWrap, disabled && styles.disabled]}
    >
      <LinearGradient
        colors={GRADIENTS[variant]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={[styles.base, compact ? styles.compact : styles.regular]}
      >
        {content}
      </LinearGradient>
    </SpringPressable>
  );
};

const styles = StyleSheet.create({
  shadowWrap: {
    borderRadius: RADII.pill,
    overflow: 'hidden',
    ...(SHADOWS.soft as object),
  },
  base: {
    borderRadius: RADII.pill,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: SPACING.lg + 2,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  regular: { minHeight: 46 },
  compact: { minHeight: 37, paddingHorizontal: SPACING.md + 2 },
  outlineBg: {
    backgroundColor: COLORS.white,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  disabled: { opacity: 0.45 },
  label: { fontSize: 13.5, fontWeight: '700', letterSpacing: -0.1 },
  labelCompact: { fontSize: 12 },
});
