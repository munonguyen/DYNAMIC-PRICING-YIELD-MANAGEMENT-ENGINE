import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import type { SlotListingQuote } from '@/types/domain';
import { SpringPressable } from '@/components/common/MotionPrimitives';
import { COLORS, RADII, SPACING } from '@/theme';
import { formatSlotWindow, formatVnd } from '@/utils/formatters';

interface SlotPillProps {
  slot: SlotListingQuote;
  selected: boolean;
  onPress: () => void;
}

export const SlotPill: React.FC<SlotPillProps> = ({ slot, selected, onPress }) => {
  const { t } = useTranslation();
  const soldOut = slot.availableCourts <= 0;

  const body = (
    <>
      <View style={styles.topRow}>
        <View style={styles.timeRow}>
          <Ionicons
            name={selected ? 'checkmark-circle' : 'time-outline'}
            size={15}
            color={selected ? COLORS.mint : COLORS.forest}
          />
          <Text style={[styles.windowText, selected && styles.textSelected]}>
            {formatSlotWindow(slot.slotStart, slot.slotEnd)}
          </Text>
        </View>

        <View
          style={[
            styles.tagWrap,
            selected
              ? styles.tagSelected
              : slot.demandTag === 'PRIME_SURGE'
                ? styles.tagSurge
                : slot.demandTag === 'OFF_PEAK'
                  ? styles.tagOffPeak
                  : styles.tagNormal,
          ]}
        >
          <Text
            style={[
              styles.tagText,
              selected
                ? styles.tagTextSelected
                : slot.demandTag === 'PRIME_SURGE'
                  ? styles.tagTextSurge
                  : slot.demandTag === 'OFF_PEAK'
                    ? styles.tagTextOffPeak
                    : styles.tagTextNormal,
            ]}
          >
            {soldOut
              ? t('slotPill.soldOut')
              : slot.demandTag === 'PRIME_SURGE'
                ? t('slotPill.peakHour')
                : slot.demandTag === 'OFF_PEAK'
                  ? t('slotPill.offPeakDeal')
                  : t('slotPill.available')}
          </Text>
        </View>
      </View>

      <View style={styles.bottomRow}>
        <Text style={[styles.availText, selected && styles.subSelected]}>
          {t('slotPill.courtsAvailable', {
            avail: slot.availableCourts,
            total: slot.totalCapacity,
          })}
        </Text>
        <Text style={[styles.priceText, selected && styles.priceSelected]}>
          {formatVnd(slot.currentDynamicPrice)}
        </Text>
      </View>
    </>
  );

  return (
    <SpringPressable
      onPress={onPress}
      disabled={soldOut}
      haptic="selection"
      scaleTo={0.98}
    >
      {selected ? (
        <LinearGradient
          colors={['#1F5B3D', '#113522']}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={[styles.container, styles.selected]}
        >
          {body}
        </LinearGradient>
      ) : (
        <View style={[styles.container, soldOut ? styles.soldOut : styles.idle]}>
          {body}
        </View>
      )}
    </SpringPressable>
  );
};

const styles = StyleSheet.create({
  container: {
    borderRadius: RADII.lg,
    borderWidth: 1.5,
    paddingHorizontal: SPACING.md + 2,
    paddingVertical: SPACING.md,
    gap: 6,
  },
  idle: { backgroundColor: COLORS.white, borderColor: COLORS.border },
  selected: { backgroundColor: COLORS.forest, borderColor: COLORS.forest },
  soldOut: { backgroundColor: COLORS.surfaceSoft, borderColor: COLORS.border, opacity: 0.48 },
  pressed: { opacity: 0.88, transform: [{ scale: 0.99 }] },
  topRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  timeRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  windowText: {
    fontSize: 13.5,
    fontWeight: '800',
    color: COLORS.ink,
    fontVariant: ['tabular-nums'],
  },
  textSelected: { color: COLORS.white },
  tagWrap: { paddingHorizontal: 8, paddingVertical: 2.5, borderRadius: RADII.pill },
  tagSelected: { backgroundColor: COLORS.mint },
  tagSurge: { backgroundColor: COLORS.amberBg },
  tagOffPeak: { backgroundColor: COLORS.mint },
  tagNormal: { backgroundColor: COLORS.surfaceSoft },
  tagText: { fontSize: 10, fontWeight: '800' },
  tagTextSelected: { color: COLORS.mintInk },
  tagTextSurge: { color: COLORS.amberText },
  tagTextOffPeak: { color: COLORS.mintInk },
  tagTextNormal: { color: COLORS.muted },
  bottomRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' },
  availText: { fontSize: 12, color: COLORS.muted, fontWeight: '500' },
  subSelected: { color: 'rgba(255,255,255,0.82)' },
  priceText: {
    fontSize: 15,
    fontWeight: '800',
    color: COLORS.coral,
    fontVariant: ['tabular-nums'],
  },
  priceSelected: { color: COLORS.mint },
});
