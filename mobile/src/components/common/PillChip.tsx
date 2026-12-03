import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import type { IoniconName } from '@/constants/navigation';
import { SpringPressable } from '@/components/common/MotionPrimitives';
import { COLORS, RADII, SPACING, TYPOGRAPHY } from '@/theme';

interface PillChipProps {
  label: string;
  icon?: IoniconName;
  active?: boolean;
  disabled?: boolean;
  onPress: () => void;
}

export const PillChip: React.FC<PillChipProps> = ({
  label,
  icon,
  active = false,
  disabled = false,
  onPress,
}) => {
  const color = active ? COLORS.mint : COLORS.bodyInk;
  const inner = (
    <View style={styles.row}>
      {icon ? <Ionicons name={icon} size={13} color={color} /> : null}
      <Text style={[styles.text, { color }]}>{label}</Text>
    </View>
  );

  return (
    <SpringPressable
      accessibilityRole="button"
      accessibilityState={{ selected: active, disabled }}
      disabled={disabled}
      haptic="selection"
      scaleTo={0.95}
      onPress={onPress}
      style={[disabled && styles.disabled]}
    >
      {active ? (
        <LinearGradient
          colors={['#1F5B3D', '#123623']}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={[styles.pill, styles.pillActive]}
        >
          {inner}
        </LinearGradient>
      ) : (
        <View style={[styles.pill, styles.pillIdle]}>{inner}</View>
      )}
    </SpringPressable>
  );
};

const styles = StyleSheet.create({
  pill: {
    paddingHorizontal: SPACING.md + 3,
    paddingVertical: SPACING.xs + 3.5,
    borderRadius: RADII.pill,
    borderWidth: 1,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  disabled: { opacity: 0.55 },
  pillActive: { borderColor: COLORS.forest },
  pillIdle: { backgroundColor: COLORS.white, borderColor: COLORS.border },
  text: { ...TYPOGRAPHY.caption, fontWeight: '700' },
});
