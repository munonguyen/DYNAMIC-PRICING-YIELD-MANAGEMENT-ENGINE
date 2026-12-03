import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import { COLORS, RADII, SHADOWS, SPACING, TYPOGRAPHY } from '@/theme';
import { VoucherEntryCard } from './VoucherEntryCard';
import {
  formatBillableMinutesLabel,
  formatDurationSeconds,
  formatHcmDateTime,
  formatHcmTime,
  formatVnd,
  getFundingBadgePalette,
  getPhaseBadgePalette,
  getRefundStatusPalette,
  type MeteredRentalView,
} from './types';

export interface CustomerMeteredRentalViewProps {
  rental: MeteredRentalView;
  capHours: number;
  onCapHoursChange?: (hours: number) => void;
  draftVoucherCode: string;
  onDraftVoucherCodeChange: (code: string) => void;
  onApplyVoucher: (code: string) => void;
  onRemoveVoucher: () => void;
  onQuickSelectSampleVoucher?: (code: string) => void;
  displayElapsedSeconds?: number;
  onOpenStaffEndFlow?: () => void;
  isPreview?: boolean;
}

const CAP_OPTIONS = [
  { hours: 2, label: '2h · 23:00' },
  { hours: 3, label: '3h · 00:00' },
  { hours: 4, label: '4h · 01:00' },
];

export const CustomerMeteredRentalView: React.FC<CustomerMeteredRentalViewProps> = ({
  rental,
  capHours,
  onCapHoursChange,
  draftVoucherCode,
  onDraftVoucherCodeChange,
  onApplyVoucher,
  onRemoveVoucher,
  onQuickSelectSampleVoucher,
  displayElapsedSeconds,
  onOpenStaffEndFlow,
  isPreview = true,
}) => {
  const { t } = useTranslation();
  const phasePalette = getPhaseBadgePalette(rental.phase);
  const fundingPalette = getFundingBadgePalette(rental.fundingState);
  const refundPalette = getRefundStatusPalette(rental.refundStatus, rental.phase);

  const capHoldExample = capHours * rental.hourlyRate;
  const elapsedSec = displayElapsedSeconds ?? rental.billableSeconds ?? 0;
  const budgetCap = Math.max(1, rental.prepaidAmount || capHoldExample);
  const usedPct = Math.min(100, Math.round((rental.grossAmount / budgetCap) * 100));
  const remainingBudget = Math.max(0, rental.prepaidAmount - rental.grossAmount);
  const nearExhaustion =
    rental.phase === 'ACTIVE' &&
    rental.prepaidAmount > 0 &&
    (usedPct >= 80 || remainingBudget <= Math.round(rental.hourlyRate * 0.25));

  const isVoucherChecking = rental.voucher?.status === 'CHECKING';
  const showSettledStatement =
    rental.phase === 'SETTLEMENT_PENDING' ||
    rental.phase === 'COMPLETED' ||
    rental.phase === 'REVIEW_REQUIRED';

  return (
    <View style={styles.container}>
      {/* Main Booking Summary */}
      <View style={styles.card}>
        <View style={styles.badgeRow}>
          <View style={styles.darkTag}>
            <Text style={styles.darkTagText}>{t('metered.customer.badge')}</Text>
          </View>
          <View
            style={[
              styles.phaseTag,
              { backgroundColor: phasePalette.bg, borderColor: phasePalette.border },
            ]}
          >
            <Text style={[styles.phaseTagText, { color: phasePalette.text }]}>
              {phasePalette.label}
            </Text>
          </View>
        </View>

        <Text style={styles.courtTitle}>
          {rental.courtName || t('metered.customer.defaultCourtName')}
        </Text>
        <Text style={styles.metaText}>
          {t('metered.customer.metaLine', {
            id: rental.reservationId,
            time: formatHcmTime(rental.scheduledStartAt),
          })}
        </Text>

        <View style={styles.rateStrip}>
          <Text style={styles.rateLabel}>{t('metered.customer.hourlyRateLabel')}</Text>
          <Text style={styles.rateValue}>
            {t('metered.customer.hourlyRateVal', { rate: formatVnd(rental.hourlyRate) })}
          </Text>
        </View>

        {/* Cap selector & Prepayment Disclosure */}
        <View style={styles.prepayBox}>
          <View style={styles.rowBetween}>
            <Text style={styles.subTitle}>{t('metered.customer.prepayTitle')}</Text>
            <View style={[styles.fundPill, { backgroundColor: fundingPalette.bg }]}>
              <Text style={[styles.fundPillText, { color: fundingPalette.text }]}>
                {fundingPalette.label}
              </Text>
            </View>
          </View>

          {onCapHoursChange ? (
            <View style={{ gap: 6 }}>
              <View style={styles.capRow}>
                {CAP_OPTIONS.map((opt) => {
                  const selected = capHours === opt.hours;
                  const capEditable =
                    rental.phase === 'AWAITING_PREPAYMENT' && rental.fundingState !== 'VERIFIED';
                  return (
                    <Pressable
                      key={opt.hours}
                      accessibilityRole="radio"
                      accessibilityState={{ checked: selected, disabled: !capEditable }}
                      disabled={!capEditable}
                      onPress={() => {
                        if (capEditable) onCapHoursChange(opt.hours);
                      }}
                      style={[
                        styles.capTile,
                        selected && styles.capTileSelected,
                        !capEditable && { opacity: 0.7 },
                      ]}
                    >
                      <Text style={[styles.capTitle, selected && { color: COLORS.white }]}>
                        {opt.label}
                      </Text>
                      <Text style={[styles.capAmount, selected && { color: COLORS.mint }]}>
                        {formatVnd(opt.hours * rental.hourlyRate)}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
              {rental.phase !== 'AWAITING_PREPAYMENT' || rental.fundingState === 'VERIFIED' ? (
                <Text style={styles.moneyHint}>
                  {t('metered.customer.capLockedHint', { hours: capHours })}
                </Text>
              ) : null}
            </View>
          ) : null}

          <View style={styles.moneyGrid}>
            <View style={styles.moneyCell}>
              <Text style={styles.moneyLbl}>
                {t('metered.customer.capPrepayLabel', { hours: capHours })}
              </Text>
              <Text style={styles.moneyVal}>
                {formatVnd(rental.prepaidAmount > 0 ? rental.prepaidAmount : capHoldExample)}
              </Text>
              <Text style={styles.moneyHint}>
                {t('metered.customer.verifiedAmountHint', { amount: formatVnd(rental.prepaidAmount) })}
              </Text>
            </View>
            <View style={styles.moneyCell}>
              <Text style={styles.moneyLbl}>
                {rental.phase === 'COMPLETED'
                  ? t('metered.customer.beforeVoucherLabel')
                  : t('metered.customer.estimatedRentalLabel')}
              </Text>
              <Text style={styles.moneyVal}>{formatVnd(rental.grossAmount)}</Text>
              <Text style={styles.moneyHint}>
                {isVoucherChecking
                  ? t('metered.customer.checkingVoucherHint')
                  : rental.discountAmount > 0
                    ? t('metered.customer.afterVoucherHint', { amount: formatVnd(rental.amountDue) })
                    : t('metered.customer.actualMinutesHint')}
              </Text>
            </View>
            <View style={styles.moneyCell}>
              <Text style={styles.moneyLbl}>{t('metered.customer.diffLabel')}</Text>
              <Text style={[styles.moneyVal, { color: COLORS.sky }]}>
                {rental.refundDue > 0
                  ? formatVnd(rental.refundDue)
                  : rental.additionalDue > 0
                    ? formatVnd(rental.additionalDue)
                    : formatVnd(0)}
              </Text>
              <Text style={styles.moneyHint}>
                {rental.refundDue > 0
                  ? refundPalette.label
                  : rental.additionalDue > 0
                    ? t('metered.customer.additionalDueHint')
                    : t('metered.customer.settledAtStopHint')}
              </Text>
            </View>
          </View>

          {rental.fundingState === 'PENDING' && (rental.pendingTopUpAmount ?? 0) > 0 ? (
            <View style={styles.pendingBanner}>
              <Text style={styles.pendingBannerText}>
                {t('metered.customer.pendingBanner', {
                  pending: formatVnd(rental.pendingTopUpAmount ?? 0),
                  verified: formatVnd(rental.prepaidAmount),
                })}
              </Text>
            </View>
          ) : null}

          <Text style={styles.disclosureText}>
            {t('metered.customer.disclosure', {
              unitSec: rental.billingUnitSeconds,
              minSec: rental.minimumBillableSeconds,
              capAmt: formatVnd(capHoldExample),
              hours: capHours,
            })}
          </Text>
        </View>
      </View>

      {/* Voucher Card */}
      <VoucherEntryCard
        draftCode={draftVoucherCode}
        onDraftCodeChange={onDraftVoucherCodeChange}
        voucher={rental.voucher}
        discountAmount={rental.discountAmount}
        phase={rental.phase}
        onApplyVoucher={onApplyVoucher}
        onRemoveVoucher={onRemoveVoucher}
        onQuickSelectSample={onQuickSelectSampleVoucher}
      />

      {/* AWAITING PREPAYMENT */}
      {rental.phase === 'AWAITING_PREPAYMENT' ? (
        <View style={styles.awaitBox}>
          <Ionicons name="wallet-outline" size={20} color={COLORS.amberText} />
          <View style={{ flex: 1, gap: 4 }}>
            <Text style={styles.awaitTitle}>{t('metered.customer.awaitTitle')}</Text>
            <Text style={styles.awaitDesc}>
              {t('metered.customer.awaitDesc', { capAmt: formatVnd(capHoldExample) })}
              {isPreview ? t('metered.customer.awaitPreviewNote') : ''}
            </Text>
          </View>
        </View>
      ) : null}

      {/* READY */}
      {rental.phase === 'READY' ? (
        <View style={styles.readyCard}>
          <Text style={styles.readyTitle}>{t('metered.customer.readyTitle')}</Text>
          <Text style={styles.metaText}>{t('metered.customer.readyDesc')}</Text>

          <View style={styles.badgeRow}>
            <View style={[styles.fundPill, { backgroundColor: COLORS.mint }]}>
              <Text style={[styles.fundPillText, { color: COLORS.forest }]}>
                {t('metered.customer.readyPrepaidPill', { amount: formatVnd(rental.prepaidAmount) })}
              </Text>
            </View>
            <View style={[styles.fundPill, { backgroundColor: COLORS.mint }]}>
              <Text style={[styles.fundPillText, { color: COLORS.forest }]}>
                ✓{' '}
                {rental.contactVerified
                  ? t('metered.customer.readyContactVerified')
                  : t('metered.customer.readyContactPending')}
              </Text>
            </View>
          </View>

          <View style={styles.qrPlaceholder}>
            <View style={styles.qrDummyFrame}>
              <Ionicons name="qr-code-outline" size={44} color={COLORS.subtleText} />
              <View style={styles.nonScanBadge}>
                <Text style={styles.nonScanBadgeText}>{t('metered.customer.nonScanBadge')}</Text>
              </View>
            </View>
            <Text style={styles.qrNoticeTitle}>{t('metered.customer.qrNoticeTitle')}</Text>
          </View>
        </View>
      ) : null}

      {/* ACTIVE */}
      {rental.phase === 'ACTIVE' ? (
        <View style={styles.activeHero}>
          <View style={styles.rowBetween}>
            <View style={styles.activeBadge}>
              <Text style={styles.activeBadgeText}>{t('metered.customer.activeBadge')}</Text>
            </View>
            <Text style={styles.activeCapText}>
              {t('metered.customer.activeCapText', { time: formatHcmTime(rental.reservedUntil) })}
            </Text>
          </View>

          <Text style={styles.activeClock}>{formatDurationSeconds(elapsedSec)}</Text>
          <Text style={styles.activeClockHint}>
            {t('metered.customer.activeClockHint', { time: formatHcmDateTime(rental.startedAt) })}
          </Text>

          <View style={styles.budgetBox}>
            <View style={styles.rowBetween}>
              <Text style={styles.budgetLbl}>
                {t('metered.customer.budgetEstimate', { amount: formatVnd(rental.grossAmount) })}
              </Text>
              <Text style={styles.budgetCap}>
                {t('metered.customer.budgetPrepaid', { amount: formatVnd(rental.prepaidAmount) })}
              </Text>
            </View>
            <View style={styles.progressTrack}>
              <View
                style={[
                  styles.progressFill,
                  {
                    width: `${usedPct}%`,
                    backgroundColor: nearExhaustion ? '#FBBF24' : '#A3E635',
                  },
                ]}
              />
            </View>
            <Text style={styles.budgetRem}>
              {t('metered.customer.budgetRemaining', {
                rate: formatVnd(rental.hourlyRate),
                rem: formatVnd(remainingBudget),
              })}
            </Text>
          </View>

          {nearExhaustion ? (
            <View style={styles.exhaustAlert}>
              <Ionicons name="warning-outline" size={18} color="#FDE68A" />
              <Text style={styles.exhaustText}>
                {t('metered.customer.exhaustWarn', {
                  rem: formatVnd(remainingBudget),
                  until: formatHcmTime(rental.reservedUntil),
                })}
              </Text>
            </View>
          ) : null}

          <View style={styles.bgRuleBox}>
            <Text style={styles.bgRuleText}>{t('metered.customer.bgRule')}</Text>
          </View>

          {onOpenStaffEndFlow ? (
            <Pressable
              accessibilityRole="button"
              onPress={onOpenStaffEndFlow}
              style={styles.staffLinkBtn}
            >
              <Text style={styles.staffLinkText}>{t('metered.customer.staffEndLink')}</Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}

      {/* COMPLETED / SETTLEMENT_PENDING / REVIEW_REQUIRED */}
      {showSettledStatement ? (
        <View style={styles.card}>
          <View style={styles.rowBetween}>
            <Text style={styles.courtTitle}>{t('metered.customer.statementTitle')}</Text>
            <View
              style={[
                styles.phaseTag,
                { backgroundColor: refundPalette.bg, borderColor: refundPalette.border },
              ]}
            >
              <Text style={[styles.phaseTagText, { color: refundPalette.text }]}>
                {refundPalette.label}
              </Text>
            </View>
          </View>

          <Text style={styles.metaText}>
            {t('metered.customer.statementDuration', {
              start: formatHcmTime(rental.startedAt),
              end: formatHcmTime(rental.stoppedAt),
              dur: formatBillableMinutesLabel(rental.billableSeconds ?? elapsedSec),
            })}
          </Text>

          <View style={styles.statementBox}>
            <View style={styles.statRow}>
              <Text style={styles.statLbl}>{t('metered.customer.grossRentalRow')}</Text>
              <Text style={styles.statVal}>{formatVnd(rental.grossAmount)}</Text>
            </View>
            <View style={styles.statRow}>
              <Text style={styles.statLbl}>
                {t('metered.customer.voucherRow')} {rental.voucher ? `(${rental.voucher.code})` : ''}
              </Text>
              <Text style={[styles.statVal, { color: COLORS.forest }]}>
                {rental.discountAmount > 0 ? `-${formatVnd(rental.discountAmount)}` : formatVnd(0)}
              </Text>
            </View>
            <View style={styles.statRow}>
              <Text style={[styles.statLbl, { fontWeight: '800', color: COLORS.ink }]}>
                {t('metered.customer.totalDueRow')}
              </Text>
              <Text style={styles.statVal}>{formatVnd(rental.amountDue)}</Text>
            </View>
            <View style={styles.statRow}>
              <Text style={styles.statLbl}>{t('metered.customer.prepaidRow')}</Text>
              <Text style={styles.statVal}>{formatVnd(rental.prepaidAmount)}</Text>
            </View>
            {rental.additionalDue > 0 ? (
              <View style={styles.statRow}>
                <Text style={[styles.statLbl, { color: COLORS.danger, fontWeight: '800' }]}>
                  {t('metered.customer.additionalDueRow')}
                </Text>
                <Text style={[styles.statVal, { color: COLORS.danger }]}>
                  {formatVnd(rental.additionalDue)}
                </Text>
              </View>
            ) : null}
            <View style={[styles.statRow, { borderBottomWidth: 0 }]}>
              <Text style={[styles.statLbl, { color: COLORS.sky, fontWeight: '800' }]}>
                {t('metered.customer.refundDueRow')}
              </Text>
              <Text style={[styles.statVal, { color: COLORS.sky, fontSize: 15 }]}>
                {formatVnd(rental.refundDue)}
              </Text>
            </View>
          </View>

          <View
            style={[
              styles.refundNoteBox,
              { backgroundColor: refundPalette.bg, borderColor: refundPalette.border },
            ]}
          >
            <Text style={[styles.refundNoteTitle, { color: refundPalette.text }]}>
              {t('metered.customer.refundStatusTitle', { label: refundPalette.label })}
            </Text>
            <Text style={[styles.refundNoteText, { color: refundPalette.text }]}>
              {refundPalette.note}
            </Text>
          </View>
        </View>
      ) : null}
    </View>
  );
};

const styles = StyleSheet.create({
  container: { gap: SPACING.md },
  card: {
    backgroundColor: COLORS.white,
    borderRadius: RADII.xl,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: SPACING.lg,
    gap: SPACING.sm + 2,
    ...(SHADOWS.card as object),
  },
  badgeRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  darkTag: {
    backgroundColor: COLORS.forest,
    borderRadius: RADII.pill,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  darkTagText: { fontSize: 11, fontWeight: '800', color: COLORS.mint },
  phaseTag: {
    borderWidth: 1,
    borderRadius: RADII.pill,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  phaseTagText: { fontSize: 11, fontWeight: '800' },
  courtTitle: { ...TYPOGRAPHY.sectionTitle, color: COLORS.ink },
  metaText: { fontSize: 12, color: COLORS.muted },
  rateStrip: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: COLORS.forestSoft,
    borderRadius: RADII.md,
    paddingHorizontal: SPACING.md,
    paddingVertical: 9,
  },
  rateLabel: { fontSize: 12, fontWeight: '700', color: COLORS.forest },
  rateValue: { fontSize: 15, fontWeight: '900', color: COLORS.forest },
  prepayBox: {
    backgroundColor: COLORS.surfaceSoft,
    borderRadius: RADII.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: SPACING.md,
    gap: SPACING.sm + 2,
  },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  subTitle: { fontSize: 12.5, fontWeight: '800', color: COLORS.ink, flex: 1 },
  fundPill: { borderRadius: RADII.pill, paddingHorizontal: 8, paddingVertical: 3 },
  fundPillText: { fontSize: 10.5, fontWeight: '800' },
  capRow: { flexDirection: 'row', gap: 6 },
  capTile: {
    flex: 1,
    backgroundColor: COLORS.white,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADII.md,
    padding: 8,
    gap: 2,
  },
  capTileSelected: { backgroundColor: COLORS.forest, borderColor: COLORS.forest },
  capTitle: { fontSize: 11.5, fontWeight: '800', color: COLORS.ink },
  capAmount: { fontSize: 11, fontWeight: '700', color: COLORS.muted },
  moneyGrid: { flexDirection: 'row', gap: 6 },
  moneyCell: {
    flex: 1,
    backgroundColor: COLORS.white,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADII.md,
    padding: 9,
    gap: 2,
  },
  moneyLbl: { fontSize: 10, color: COLORS.muted, fontWeight: '600' },
  moneyVal: { fontSize: 13.5, fontWeight: '900', color: COLORS.ink },
  moneyHint: { fontSize: 10, color: COLORS.muted },
  pendingBanner: {
    backgroundColor: COLORS.amberBg,
    borderWidth: 1,
    borderColor: COLORS.amberBorder,
    borderRadius: RADII.md,
    padding: SPACING.sm + 2,
  },
  pendingBannerText: { fontSize: 11.5, color: COLORS.amberText, fontWeight: '600' },
  disclosureText: { fontSize: 11.5, color: COLORS.bodyInk, lineHeight: 17 },
  awaitBox: {
    flexDirection: 'row',
    gap: 10,
    backgroundColor: COLORS.amberBg,
    borderWidth: 1,
    borderColor: COLORS.amberBorder,
    borderRadius: RADII.xl,
    padding: SPACING.lg,
  },
  awaitTitle: { fontSize: 13.5, fontWeight: '800', color: COLORS.amberText },
  awaitDesc: { fontSize: 12, color: COLORS.amberText, lineHeight: 17 },
  readyCard: {
    backgroundColor: COLORS.white,
    borderRadius: RADII.xl,
    borderWidth: 1,
    borderColor: '#86EFAC',
    padding: SPACING.lg,
    gap: SPACING.sm + 2,
    ...(SHADOWS.card as object),
  },
  readyTitle: { fontSize: 16, fontWeight: '900', color: COLORS.forest },
  qrPlaceholder: {
    alignItems: 'center',
    borderWidth: 2,
    borderStyle: 'dashed',
    borderColor: COLORS.border,
    backgroundColor: COLORS.surfaceSoft,
    borderRadius: RADII.lg,
    padding: SPACING.lg,
    gap: 10,
  },
  qrDummyFrame: {
    width: 128,
    height: 128,
    backgroundColor: COLORS.white,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADII.lg,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  nonScanBadge: {
    backgroundColor: COLORS.amberBg,
    borderRadius: 6,
    paddingHorizontal: 7,
    paddingVertical: 2,
  },
  nonScanBadgeText: { fontSize: 9.5, fontWeight: '900', color: COLORS.amberText },
  qrNoticeTitle: {
    fontSize: 11.5,
    fontWeight: '800',
    color: COLORS.ink,
    textAlign: 'center',
  },
  activeHero: {
    backgroundColor: COLORS.forestDark,
    borderRadius: RADII.xxl,
    padding: SPACING.lg,
    gap: SPACING.sm + 2,
    ...(SHADOWS.card as object),
  },
  activeBadge: {
    backgroundColor: 'rgba(255,255,255,0.12)',
    borderRadius: RADII.pill,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  activeBadgeText: { fontSize: 10.5, fontWeight: '800', color: COLORS.mint },
  activeCapText: { fontSize: 11.5, fontWeight: '700', color: 'rgba(255,255,255,0.8)' },
  activeClock: { fontSize: 30, fontWeight: '900', color: COLORS.white, letterSpacing: 1 },
  activeClockHint: { fontSize: 11.5, color: 'rgba(255,255,255,0.75)' },
  budgetBox: {
    backgroundColor: 'rgba(255,255,255,0.08)',
    borderRadius: RADII.lg,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.12)',
    padding: SPACING.md,
    gap: 8,
  },
  budgetLbl: { fontSize: 12, fontWeight: '700', color: COLORS.white },
  budgetCap: { fontSize: 12, fontWeight: '800', color: COLORS.mint },
  progressTrack: {
    height: 8,
    backgroundColor: 'rgba(255,255,255,0.16)',
    borderRadius: 99,
    overflow: 'hidden',
  },
  progressFill: { height: '100%', borderRadius: 99 },
  budgetRem: { fontSize: 11, color: 'rgba(255,255,255,0.78)' },
  exhaustAlert: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    backgroundColor: 'rgba(245,158,11,0.22)',
    borderWidth: 1,
    borderColor: 'rgba(251,191,36,0.55)',
    borderRadius: RADII.lg,
    padding: SPACING.md,
  },
  exhaustText: { flex: 1, fontSize: 12, color: '#FEF3C7', fontWeight: '600', lineHeight: 17 },
  bgRuleBox: {
    backgroundColor: 'rgba(255,255,255,0.1)',
    borderRadius: RADII.md,
    padding: SPACING.md,
  },
  bgRuleText: { fontSize: 11.5, color: 'rgba(255,255,255,0.9)', lineHeight: 17 },
  staffLinkBtn: {
    backgroundColor: COLORS.mint,
    borderRadius: RADII.lg,
    paddingVertical: 12,
    alignItems: 'center',
  },
  staffLinkText: { fontSize: 13, fontWeight: '900', color: COLORS.forest },
  statementBox: {
    backgroundColor: COLORS.surfaceSoft,
    borderRadius: RADII.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    paddingHorizontal: SPACING.md,
  },
  statRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.borderLight,
    gap: 8,
  },
  statLbl: { fontSize: 12, color: COLORS.bodyInk, flex: 1 },
  statVal: { fontSize: 13, fontWeight: '800', color: COLORS.ink },
  refundNoteBox: {
    borderWidth: 1,
    borderRadius: RADII.lg,
    padding: SPACING.md,
    gap: 3,
  },
  refundNoteTitle: { fontSize: 12.5, fontWeight: '900' },
  refundNoteText: { fontSize: 11.5, lineHeight: 17 },
});
