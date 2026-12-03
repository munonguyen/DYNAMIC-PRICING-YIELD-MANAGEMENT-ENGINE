import React from 'react';
import { Pressable, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import { COLORS, RADII, SHADOWS, SPACING, TYPOGRAPHY } from '@/theme';
import { formatVnd, type BookingMode, type LessorMeteredSettings } from './types';

export interface LessorMeteredSettingsCardProps {
  settings: LessorMeteredSettings;
  onChange: (next: LessorMeteredSettings) => void;
  isPreview?: boolean;
}

export const LessorMeteredSettingsCard: React.FC<LessorMeteredSettingsCardProps> = ({
  settings,
  onChange,
  isPreview = true,
}) => {
  const { t } = useTranslation();
  const setMode = (bookingMode: BookingMode) => onChange({ ...settings, bookingMode });

  return (
    <View style={styles.card}>
      <View style={styles.headerRow}>
        <View style={styles.iconBox}>
          <Ionicons name="options-outline" size={18} color={COLORS.mint} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={styles.title}>{t('metered.lessor.title')}</Text>
          <Text style={styles.sub}>{t('metered.lessor.sub')}</Text>
        </View>
      </View>

      {isPreview ? (
        <View style={styles.previewTag}>
          <Text style={styles.previewTagText}>{t('metered.lessor.previewTag')}</Text>
        </View>
      ) : null}

      <View style={styles.modeRow}>
        <Pressable
          accessibilityRole="radio"
          accessibilityState={{ checked: settings.bookingMode === 'FIXED_SLOT' }}
          onPress={() => setMode('FIXED_SLOT')}
          style={[
            styles.modeTile,
            settings.bookingMode === 'FIXED_SLOT' && styles.modeTileActiveForest,
          ]}
        >
          <Text style={styles.modeTitle}>{t('metered.lessor.fixedTitle')}</Text>
          <Text style={styles.modeDesc}>{t('metered.lessor.fixedDesc')}</Text>
        </Pressable>

        <Pressable
          accessibilityRole="radio"
          accessibilityState={{ checked: settings.bookingMode === 'METERED' }}
          onPress={() => setMode('METERED')}
          style={[
            styles.modeTile,
            settings.bookingMode === 'METERED' && styles.modeTileActiveSky,
          ]}
        >
          <Text style={styles.modeTitle}>{t('metered.lessor.meteredTitle')}</Text>
          <Text style={styles.modeDesc}>{t('metered.lessor.meteredDesc')}</Text>
        </Pressable>
      </View>

      <View style={styles.fieldRow}>
        <View style={styles.fieldCol}>
          <Text style={styles.label}>{t('metered.lessor.hourlyRateLabel')}</Text>
          <TextInput
            value={String(settings.hourlyRate)}
            keyboardType="numeric"
            accessibilityLabel={t('metered.lessor.hourlyRateA11y')}
            onChangeText={(val) =>
              onChange({ ...settings, hourlyRate: Math.max(0, Number(val.replace(/[^0-9]/g, '')) || 0) })
            }
            style={styles.input}
          />
          <Text style={styles.hint}>
            {t('metered.lessor.hourlyRateHint', { rate: formatVnd(settings.hourlyRate) })}
          </Text>
        </View>
        <View style={styles.fieldCol}>
          <Text style={styles.label}>{t('metered.lessor.billingUnitLabel')}</Text>
          <TextInput
            value={String(settings.billingUnitSeconds)}
            keyboardType="numeric"
            accessibilityLabel={t('metered.lessor.billingUnitA11y')}
            onChangeText={(val) =>
              onChange({
                ...settings,
                billingUnitSeconds: Math.max(60, Number(val.replace(/[^0-9]/g, '')) || 60),
              })
            }
            style={styles.input}
          />
          <Text style={styles.hint}>
            {t('metered.lessor.billingUnitHint', { mins: Math.round(settings.billingUnitSeconds / 60) })}
          </Text>
        </View>
      </View>

      <View style={styles.fieldRow}>
        <View style={styles.fieldCol}>
          <Text style={styles.label}>{t('metered.lessor.minBillableLabel')}</Text>
          <TextInput
            value={String(settings.minimumBillableSeconds)}
            keyboardType="numeric"
            accessibilityLabel={t('metered.lessor.minBillableA11y')}
            onChangeText={(val) =>
              onChange({
                ...settings,
                minimumBillableSeconds: Math.max(60, Number(val.replace(/[^0-9]/g, '')) || 60),
              })
            }
            style={styles.input}
          />
        </View>
        <View style={styles.fieldCol}>
          <Text style={styles.label}>{t('metered.lessor.maxDurationLabel')}</Text>
          <TextInput
            value={String(settings.maxDurationMinutes)}
            keyboardType="numeric"
            accessibilityLabel={t('metered.lessor.maxDurationA11y')}
            onChangeText={(val) =>
              onChange({
                ...settings,
                maxDurationMinutes: Math.max(60, Number(val.replace(/[^0-9]/g, '')) || 60),
              })
            }
            style={styles.input}
          />
        </View>
      </View>

      <View style={styles.fieldRow}>
        <View style={styles.fieldCol}>
          <Text style={styles.label}>{t('metered.lessor.hardCapLabel')}</Text>
          <TextInput
            value={settings.hardEndCapTime}
            accessibilityLabel={t('metered.lessor.hardCapA11y')}
            onChangeText={(val) => onChange({ ...settings, hardEndCapTime: val })}
            placeholder="01:00"
            style={styles.input}
          />
          <Text style={styles.hint}>{t('metered.lessor.hardCapHint')}</Text>
        </View>
        <View style={styles.toggleBox}>
          <Text style={styles.toggleLabel}>{t('metered.lessor.requirePrepayLabel')}</Text>
          <Switch
            value={settings.requireVerifiedPrepayment}
            accessibilityLabel={t('metered.lessor.requirePrepayA11y')}
            onValueChange={(v) => onChange({ ...settings, requireVerifiedPrepayment: v })}
          />
        </View>
      </View>

      <View style={styles.policyBox}>
        <Text style={styles.policyText}>{t('metered.lessor.policyNote')}</Text>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  card: {
    backgroundColor: COLORS.white,
    borderRadius: RADII.xl,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: SPACING.lg,
    gap: SPACING.md,
    ...(SHADOWS.card as object),
  },
  headerRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  iconBox: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: COLORS.forest,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: { ...TYPOGRAPHY.sectionTitle, color: COLORS.ink },
  sub: { fontSize: 12, color: COLORS.muted },
  previewTag: {
    alignSelf: 'flex-start',
    backgroundColor: COLORS.amberBg,
    borderWidth: 1,
    borderColor: COLORS.amberBorder,
    borderRadius: RADII.pill,
    paddingHorizontal: 10,
    paddingVertical: 3,
  },
  previewTagText: { fontSize: 11, fontWeight: '800', color: COLORS.amberText },
  modeRow: { flexDirection: 'row', gap: 8 },
  modeTile: {
    flex: 1,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADII.lg,
    padding: SPACING.md,
    gap: 4,
    backgroundColor: COLORS.white,
  },
  modeTileActiveForest: { borderColor: COLORS.forest, backgroundColor: COLORS.forestSoft },
  modeTileActiveSky: { borderColor: COLORS.sky, backgroundColor: COLORS.skySoft },
  modeTitle: { fontSize: 12.5, fontWeight: '800', color: COLORS.ink },
  modeDesc: { fontSize: 11, color: COLORS.muted, lineHeight: 16 },
  fieldRow: { flexDirection: 'row', gap: SPACING.sm },
  fieldCol: { flex: 1, gap: 4 },
  label: { fontSize: 11.5, fontWeight: '700', color: COLORS.bodyInk },
  input: {
    backgroundColor: COLORS.surfaceSoft,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADII.md,
    paddingHorizontal: SPACING.md,
    paddingVertical: 9,
    fontSize: 13.5,
    fontWeight: '700',
    color: COLORS.ink,
  },
  hint: { fontSize: 11, color: COLORS.muted },
  toggleBox: {
    flex: 1,
    backgroundColor: COLORS.surfaceSoft,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADII.md,
    padding: SPACING.sm + 2,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  toggleLabel: { flex: 1, fontSize: 11.5, fontWeight: '700', color: COLORS.ink },
  policyBox: {
    backgroundColor: COLORS.forestSoft,
    borderRadius: RADII.md,
    padding: SPACING.md,
    borderWidth: 1,
    borderColor: '#CBE3D3',
  },
  policyText: { fontSize: 11.5, color: COLORS.forest, fontWeight: '600', lineHeight: 17 },
});
