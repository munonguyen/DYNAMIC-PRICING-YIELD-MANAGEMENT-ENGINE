import React from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import { COLORS, RADII, SHADOWS, SPACING, TYPOGRAPHY } from '@/theme';
import {
  formatVnd,
  getVoucherStatusPalette,
  isRentalSettledPhase,
  type MeteredVoucherInfo,
  type Phase,
} from './types';

export interface VoucherEntryCardProps {
  draftCode: string;
  onDraftCodeChange: (nextCode: string) => void;
  voucher: MeteredVoucherInfo | null;
  discountAmount: number;
  phase: Phase;
  disabled?: boolean;
  onApplyVoucher: (code: string) => void;
  onRemoveVoucher: () => void;
  onQuickSelectSample?: (code: string) => void;
}

const SAMPLE_VOUCHERS = [
  { code: 'ARENA50', hintKey: 'metered.voucher.samples.valid' },
  { code: 'OLD50', hintKey: 'metered.voucher.samples.expired' },
  { code: 'VIP300K', hintKey: 'metered.voucher.samples.ineligible' },
  { code: 'KHONGTONTAI', hintKey: 'metered.voucher.samples.invalid' },
];

export const VoucherEntryCard: React.FC<VoucherEntryCardProps> = ({
  draftCode,
  onDraftCodeChange,
  voucher,
  discountAmount,
  phase,
  disabled = false,
  onApplyVoucher,
  onRemoveVoucher,
  onQuickSelectSample,
}) => {
  const { t } = useTranslation();
  const status = voucher?.status ?? 'NONE';
  const isChecking = status === 'CHECKING';
  const isSettled = isRentalSettledPhase(phase);
  const isLocked = disabled || isChecking || isSettled;
  const palette = getVoucherStatusPalette(status);

  return (
    <View style={styles.card}>
      <View style={styles.headerRow}>
        <View style={styles.iconBox}>
          <Ionicons name="pricetag-outline" size={17} color={COLORS.forest} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={styles.title}>{t('metered.voucher.title')}</Text>
          <Text style={styles.sub}>
            {isSettled ? t('metered.voucher.settledSub') : t('metered.voucher.openSub')}
          </Text>
        </View>
      </View>

      {voucher ? (
        <View
          style={[
            styles.statusPill,
            { backgroundColor: palette.bg, borderColor: palette.border },
          ]}
        >
          <Text style={[styles.statusPillText, { color: palette.text }]}>{palette.label}</Text>
        </View>
      ) : null}

      <View style={styles.inputRow}>
        <TextInput
          value={draftCode}
          editable={!isLocked}
          onChangeText={(text) => {
            if (!isLocked) onDraftCodeChange(text.toUpperCase());
          }}
          placeholder={t('metered.voucher.placeholder')}
          placeholderTextColor={COLORS.subtleText}
          autoCapitalize="characters"
          accessibilityLabel={t('metered.voucher.inputA11y')}
          style={[styles.input, isLocked && styles.btnDisabled]}
        />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('metered.voucher.applyA11y')}
          disabled={isLocked || !draftCode.trim()}
          onPress={() => {
            if (!isLocked) onApplyVoucher(draftCode.trim().toUpperCase());
          }}
          style={[
            styles.applyBtn,
            (isLocked || !draftCode.trim()) && styles.btnDisabled,
          ]}
        >
          {isChecking ? (
            <ActivityIndicator size="small" color={COLORS.white} />
          ) : (
            <Text style={styles.applyBtnText}>{t('metered.voucher.applyBtn')}</Text>
          )}
        </Pressable>

        {(voucher || draftCode.trim()) ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('metered.voucher.removeA11y')}
            disabled={isLocked}
            onPress={() => {
              if (!isLocked) onRemoveVoucher();
            }}
            style={[styles.removeBtn, isLocked && styles.btnDisabled]}
          >
            <Text style={styles.removeBtnText}>{t('metered.voucher.removeBtn')}</Text>
          </Pressable>
        ) : null}
      </View>

      {onQuickSelectSample && !isSettled ? (
        <View style={styles.samplesWrap}>
          {SAMPLE_VOUCHERS.map((item) => (
            <Pressable
              key={item.code}
              disabled={isLocked}
              onPress={() => onQuickSelectSample(item.code)}
              style={styles.sampleChip}
            >
              <Text style={styles.sampleChipText}>
                {item.code} ({t(item.hintKey)})
              </Text>
            </Pressable>
          ))}
        </View>
      ) : null}

      {isChecking ? (
        <View style={styles.checkingBox}>
          <Text style={styles.checkingText}>
            {t('metered.voucher.checkingMsg', { code: voucher?.code || draftCode })}
          </Text>
        </View>
      ) : null}

      {!isChecking && voucher ? (
        <View
          style={[
            styles.detailBox,
            { backgroundColor: palette.bg, borderColor: palette.border },
          ]}
        >
          <View style={styles.rowBetween}>
            <Text style={[styles.detailTitle, { color: palette.text }]}>
              {voucher.code} •{' '}
              {voucher.sponsor === 'PLATFORM'
                ? t('metered.voucher.sponsorPlatform')
                : t('metered.voucher.sponsorVenue')}
            </Text>
            {(status === 'RESERVED' || status === 'APPLIED') && discountAmount > 0 ? (
              <Text style={[styles.detailAmount, { color: palette.text }]}>
                {isSettled
                  ? t('metered.voucher.settledDiscount', { amount: formatVnd(discountAmount) })
                  : t('metered.voucher.estimatedDiscount', { amount: formatVnd(discountAmount) })}
              </Text>
            ) : null}
          </View>
          <Text style={[styles.detailBody, { color: palette.text }]}>{voucher.message}</Text>
          <Text style={styles.scopeNote}>
            {voucher.eligibleScopeNote || t('metered.voucher.defaultScopeNote')}
          </Text>
        </View>
      ) : null}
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
    gap: SPACING.sm + 2,
    ...(SHADOWS.card as object),
  },
  headerRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  iconBox: {
    width: 34,
    height: 34,
    borderRadius: 12,
    backgroundColor: COLORS.mint,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: { ...TYPOGRAPHY.cardTitle, color: COLORS.ink },
  sub: { fontSize: 11.5, color: COLORS.muted },
  statusPill: {
    alignSelf: 'flex-start',
    borderWidth: 1,
    borderRadius: RADII.pill,
    paddingHorizontal: 10,
    paddingVertical: 3,
  },
  statusPillText: { fontSize: 11, fontWeight: '800' },
  inputRow: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  input: {
    flex: 1,
    backgroundColor: COLORS.surfaceSoft,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADII.md,
    paddingHorizontal: SPACING.md,
    paddingVertical: 10,
    fontSize: 13.5,
    fontWeight: '700',
    color: COLORS.ink,
  },
  applyBtn: {
    backgroundColor: COLORS.forest,
    borderRadius: RADII.md,
    paddingHorizontal: 14,
    minHeight: 42,
    alignItems: 'center',
    justifyContent: 'center',
  },
  btnDisabled: { opacity: 0.45 },
  applyBtnText: { fontSize: 12.5, fontWeight: '800', color: COLORS.white },
  removeBtn: {
    backgroundColor: COLORS.white,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADII.md,
    paddingHorizontal: 12,
    minHeight: 42,
    alignItems: 'center',
    justifyContent: 'center',
  },
  removeBtnText: { fontSize: 12.5, fontWeight: '700', color: COLORS.bodyInk },
  samplesWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  sampleChip: {
    backgroundColor: COLORS.surfaceSoft,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADII.pill,
    paddingHorizontal: 9,
    paddingVertical: 4,
  },
  sampleChipText: { fontSize: 11, fontWeight: '700', color: COLORS.ink },
  checkingBox: {
    backgroundColor: COLORS.skySoft,
    borderRadius: RADII.md,
    borderWidth: 1,
    borderColor: '#BAE6FD',
    padding: SPACING.md,
  },
  checkingText: { fontSize: 12, color: COLORS.sky, fontWeight: '600' },
  detailBox: {
    borderWidth: 1,
    borderRadius: RADII.lg,
    padding: SPACING.md,
    gap: 4,
  },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  detailTitle: { fontSize: 12, fontWeight: '800', flex: 1 },
  detailAmount: { fontSize: 12.5, fontWeight: '900' },
  detailBody: { fontSize: 12, fontWeight: '600', lineHeight: 17 },
  scopeNote: { fontSize: 11, color: COLORS.muted, lineHeight: 16 },
});
