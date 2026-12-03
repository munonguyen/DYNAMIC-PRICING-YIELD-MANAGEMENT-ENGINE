import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import { COLORS, RADII, SHADOWS, SPACING, TYPOGRAPHY } from '@/theme';
import {
  formatBillableMinutesLabel,
  formatHcmDateTime,
  formatVnd,
  getFundingBadgePalette,
  getPhaseBadgePalette,
  getRefundStatusPalette,
  type MeteredRentalView,
  type StaffActionKind,
  type StaffTerminalState,
} from './types';

export interface StaffMeteredTerminalProps {
  rental: MeteredRentalView;
  terminal: StaffTerminalState;
  stopPreviewRental?: MeteredRentalView;
  onRequestAction: (action: StaffActionKind) => void;
  onCancelConfirmation: () => void;
  onConfirmAction: (action: StaffActionKind) => void;
  onTriggerGuardDemo?: (
    kind: 'INSUFFICIENT' | 'WRONG_VENUE' | 'OFFLINE' | 'DUPLICATE' | 'CLEAR',
  ) => void;
  isPreview?: boolean;
}

export const StaffMeteredTerminal: React.FC<StaffMeteredTerminalProps> = ({
  rental,
  terminal,
  stopPreviewRental,
  onRequestAction,
  onCancelConfirmation,
  onConfirmAction,
  onTriggerGuardDemo,
  isPreview = true,
}) => {
  const { t } = useTranslation();
  const phasePalette = getPhaseBadgePalette(rental.phase);
  const fundingPalette = getFundingBadgePalette(rental.fundingState);
  const statement = stopPreviewRental ?? rental;
  const statementRefund = getRefundStatusPalette(statement.refundStatus, statement.phase);
  const statementVoucherStatus = statement.voucher?.status;
  const statementVoucherLabel =
    statementVoucherStatus === 'RESERVED'
      ? t('metered.staff.voucherReserved')
      : statementVoucherStatus === 'INELIGIBLE'
        ? t('metered.staff.voucherIneligible')
        : statementVoucherStatus === 'EXPIRED'
          ? t('metered.staff.voucherExpired')
          : statementVoucherStatus === 'INVALID'
            ? t('metered.staff.voucherInvalid')
            : t('metered.staff.voucherApplied');

  const hasVerifiedContact = rental.contactVerified === true;
  const isOffline = Boolean(terminal.offlineError);

  const canStart =
    rental.phase === 'READY' &&
    rental.fundingState === 'VERIFIED' &&
    hasVerifiedContact &&
    !terminal.isSubmitting &&
    !terminal.wrongVenueError &&
    !isOffline;

  const canStop =
    rental.phase === 'ACTIVE' &&
    !terminal.isSubmitting &&
    !terminal.wrongVenueError &&
    !isOffline;

  return (
    <View style={styles.card}>
      <View style={styles.badgeRow}>
        <View style={styles.terminalTag}>
          <Text style={styles.terminalTagText}>{t('metered.staff.terminalTag')}</Text>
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

      <Text style={styles.title}>{t('metered.staff.title')}</Text>
      <Text style={styles.muted}>{t('metered.staff.sub')}</Text>

      <View style={styles.orderStrip}>
        <Text style={styles.orderStripText}>
          {t('metered.staff.orderStrip', {
            id: rental.reservationId,
            customer: rental.customerName || t('metered.staff.customerFallback'),
          })}
        </Text>
      </View>

      {terminal.wrongVenueError ? (
        <View style={styles.errBox}>
          <Ionicons name="alert-circle" size={18} color={COLORS.danger} />
          <Text style={styles.errText}>
            {t('metered.staff.wrongVenue', { msg: terminal.wrongVenueError })}
          </Text>
        </View>
      ) : null}

      {terminal.offlineError ? (
        <View style={styles.warnBox}>
          <Ionicons name="cloud-offline-outline" size={18} color={COLORS.amberText} />
          <Text style={styles.warnText}>
            {t('metered.staff.offline', { msg: terminal.offlineError })}
          </Text>
        </View>
      ) : null}

      {terminal.duplicateBlockedMessage ? (
        <View style={styles.infoBox}>
          <Ionicons name="shield-checkmark-outline" size={18} color={COLORS.sky} />
          <Text style={styles.infoText}>{terminal.duplicateBlockedMessage}</Text>
        </View>
      ) : null}

      {(rental.fundingState !== 'VERIFIED' || !hasVerifiedContact) ? (
        <View style={styles.errBox}>
          <Ionicons name="lock-closed-outline" size={18} color={COLORS.danger} />
          <Text style={styles.errText}>
            {t('metered.staff.startLock')}
            {!hasVerifiedContact
              ? t('metered.staff.contactUnverified')
              : t('metered.staff.fundingInsufficient', {
                  label: fundingPalette.label,
                  amount: formatVnd(rental.prepaidAmount),
                })}
          </Text>
        </View>
      ) : null}

      {/* Separate START & STOP Buttons */}
      <View style={styles.actionsColumn}>
        <View style={[styles.actionPanel, canStart && styles.actionPanelStart]}>
          <View style={styles.rowBetween}>
            <Text style={styles.actionHeading}>{t('metered.staff.startHeading')}</Text>
            <Text style={styles.actionTag}>READY</Text>
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('metered.staff.startA11y')}
            disabled={!canStart}
            onPress={() => onRequestAction('START')}
            style={[styles.startBtn, !canStart && styles.btnDisabled]}
          >
            <Ionicons name="play" size={15} color={COLORS.white} />
            <Text style={styles.actionBtnText}>
              {terminal.isSubmitting && terminal.selectedAction === 'START'
                ? t('metered.staff.sendingStart')
                : t('metered.staff.startBtn')}
            </Text>
          </Pressable>
        </View>

        <View style={[styles.actionPanel, canStop && styles.actionPanelStop]}>
          <View style={styles.rowBetween}>
            <Text style={styles.actionHeading}>{t('metered.staff.stopHeading')}</Text>
            <Text style={styles.actionTag}>ACTIVE</Text>
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('metered.staff.stopA11y')}
            disabled={!canStop}
            onPress={() => onRequestAction('STOP')}
            style={[styles.stopBtn, !canStop && styles.btnDisabled]}
          >
            <Ionicons name="stop" size={15} color={COLORS.white} />
            <Text style={styles.actionBtnText}>
              {terminal.isSubmitting && terminal.selectedAction === 'STOP'
                ? t('metered.staff.sendingStop')
                : t('metered.staff.stopBtn')}
            </Text>
          </Pressable>
        </View>
      </View>

      {/* Confirmation Panels */}
      {terminal.awaitingConfirmation && terminal.selectedAction === 'START' ? (
        <View style={styles.confirmStartBox}>
          <Text style={styles.confirmStartTitle}>{t('metered.staff.confirmStartTitle')}</Text>
          <Text style={styles.confirmBody}>
            {t('metered.staff.confirmStartBody', {
              rate: formatVnd(rental.hourlyRate),
              block: rental.billingUnitSeconds,
              prepaid: formatVnd(rental.prepaidAmount),
            })}
          </Text>
          <View style={styles.confirmBtnRow}>
            <Pressable
              disabled={!canStart}
              onPress={() => onConfirmAction('START')}
              style={[styles.startBtn, { flex: 1 }, !canStart && styles.btnDisabled]}
            >
              <Text style={styles.actionBtnText}>{t('metered.staff.confirmStartBtn')}</Text>
            </Pressable>
            <Pressable
              disabled={terminal.isSubmitting}
              onPress={onCancelConfirmation}
              style={styles.cancelBtn}
            >
              <Text style={styles.cancelBtnText}>{t('metered.staff.cancelBtn')}</Text>
            </Pressable>
          </View>
        </View>
      ) : null}

      {terminal.awaitingConfirmation && terminal.selectedAction === 'STOP' ? (
        <View style={styles.confirmStopBox}>
          <View style={styles.rowBetween}>
            <Text style={styles.confirmStopTitle}>{t('metered.staff.confirmStopTitle')}</Text>
            <View
              style={[
                styles.phaseTag,
                { backgroundColor: statementRefund.bg, borderColor: statementRefund.border },
              ]}
            >
              <Text style={[styles.phaseTagText, { color: statementRefund.text }]}>
                {statementRefund.label}
              </Text>
            </View>
          </View>

          <View style={styles.statementBox}>
            <Text style={styles.statLine}>
              {t('metered.staff.statTimeRange', {
                start: formatHcmDateTime(statement.startedAt),
                end: formatHcmDateTime(statement.stoppedAt || statement.serverTime),
              })}
            </Text>
            <Text style={styles.statLine}>
              {t('metered.staff.statDurationLabel', {
                dur:
                  statement.billableSeconds == null
                    ? t('metered.staff.awaitingServerStatement')
                    : formatBillableMinutesLabel(statement.billableSeconds),
              })}
            </Text>
            <Text style={styles.statLine}>
              {t('metered.staff.statVoucherLine', {
                gross: formatVnd(statement.grossAmount),
                code: statement.voucher?.code || t('metered.staff.noVoucherCode'),
                status: statementVoucherLabel,
                disc:
                  statement.discountAmount > 0
                    ? `-${formatVnd(statement.discountAmount)}`
                    : formatVnd(0),
              })}
            </Text>
            <Text style={styles.statLine}>
              {t('metered.staff.statFinalLine', {
                due: formatVnd(statement.amountDue),
                prepaid: formatVnd(statement.prepaidAmount),
              })}
            </Text>
            <Text style={[styles.statLine, { fontWeight: '900', color: COLORS.sky }]}>
              •{' '}
              {statement.additionalDue > 0
                ? t('metered.staff.collectCounter', { amount: formatVnd(statement.additionalDue) })
                : t('metered.staff.refundDiff', {
                    amount: formatVnd(statement.refundDue),
                    label: statementRefund.label,
                  })}
            </Text>
          </View>

          <Text style={styles.confirmStopWarn}>
            {t('metered.staff.confirmStopWarn', {
              label: statementRefund.label,
              amount: formatVnd(statement.refundDue),
            })}
          </Text>

          <View style={styles.confirmBtnRow}>
            <Pressable
              disabled={!canStop}
              onPress={() => onConfirmAction('STOP')}
              style={[styles.stopBtn, { flex: 1 }, !canStop && styles.btnDisabled]}
            >
              <Text style={styles.actionBtnText}>{t('metered.staff.confirmStopBtn')}</Text>
            </Pressable>
            <Pressable
              disabled={terminal.isSubmitting}
              onPress={onCancelConfirmation}
              style={styles.cancelBtn}
            >
              <Text style={styles.cancelBtnText}>{t('metered.staff.backBtn')}</Text>
            </Pressable>
          </View>
        </View>
      ) : null}

      {isPreview && onTriggerGuardDemo ? (
        <View style={styles.guardSimWrap}>
          <Text style={styles.muted}>{t('metered.staff.guardTitle')}</Text>
          <View style={styles.guardChips}>
            {[
              { id: 'INSUFFICIENT' as const, labelKey: 'metered.staff.guardInsufficient' },
              { id: 'WRONG_VENUE' as const, labelKey: 'metered.staff.guardWrongVenue' },
              { id: 'OFFLINE' as const, labelKey: 'metered.staff.guardOffline' },
              { id: 'DUPLICATE' as const, labelKey: 'metered.staff.guardDuplicate' },
              { id: 'CLEAR' as const, labelKey: 'metered.staff.guardClear' },
            ].map((item) => (
              <Pressable
                key={item.id}
                onPress={() => onTriggerGuardDemo(item.id)}
                style={styles.guardChip}
              >
                <Text style={styles.guardChipText}>{t(item.labelKey)}</Text>
              </Pressable>
            ))}
          </View>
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
  badgeRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  terminalTag: {
    backgroundColor: COLORS.ink,
    borderRadius: RADII.pill,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  terminalTagText: { fontSize: 10.5, fontWeight: '800', color: COLORS.mint },
  phaseTag: { borderWidth: 1, borderRadius: RADII.pill, paddingHorizontal: 10, paddingVertical: 4 },
  phaseTagText: { fontSize: 10.5, fontWeight: '800' },
  title: { ...TYPOGRAPHY.sectionTitle, color: COLORS.ink },
  muted: { fontSize: 11.5, color: COLORS.muted },
  orderStrip: {
    backgroundColor: COLORS.surfaceSoft,
    borderRadius: RADII.md,
    paddingHorizontal: SPACING.md,
    paddingVertical: 8,
  },
  orderStripText: { fontSize: 12, fontWeight: '700', color: COLORS.ink },
  errBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: COLORS.dangerBg,
    borderRadius: RADII.md,
    padding: SPACING.md,
  },
  errText: { flex: 1, fontSize: 12, color: COLORS.danger, fontWeight: '700' },
  warnBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: COLORS.amberBg,
    borderRadius: RADII.md,
    padding: SPACING.md,
  },
  warnText: { flex: 1, fontSize: 12, color: COLORS.amberText, fontWeight: '700' },
  infoBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: COLORS.skySoft,
    borderRadius: RADII.md,
    padding: SPACING.md,
  },
  infoText: { flex: 1, fontSize: 12, color: COLORS.sky, fontWeight: '700' },
  actionsColumn: { gap: SPACING.sm },
  actionPanel: {
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.surfaceSoft,
    borderRadius: RADII.lg,
    padding: SPACING.md,
    gap: 8,
  },
  actionPanelStart: { borderColor: '#86EFAC', backgroundColor: '#F0FDF4' },
  actionPanelStop: { borderColor: '#FCD34D', backgroundColor: '#FFFBEB' },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  actionHeading: { fontSize: 12.5, fontWeight: '800', color: COLORS.ink, flex: 1 },
  actionTag: { fontSize: 10, fontWeight: '800', color: COLORS.muted },
  startBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    backgroundColor: COLORS.forest,
    borderRadius: RADII.md,
    minHeight: 44,
    paddingHorizontal: 14,
  },
  stopBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    backgroundColor: COLORS.coral,
    borderRadius: RADII.md,
    minHeight: 44,
    paddingHorizontal: 14,
  },
  btnDisabled: { backgroundColor: '#CBD5E1' },
  actionBtnText: { fontSize: 12.5, fontWeight: '800', color: COLORS.white },
  confirmStartBox: {
    borderWidth: 2,
    borderColor: COLORS.forest,
    backgroundColor: COLORS.forestSoft,
    borderRadius: RADII.lg,
    padding: SPACING.md,
    gap: 10,
  },
  confirmStartTitle: { fontSize: 13.5, fontWeight: '900', color: COLORS.forest },
  confirmBody: { fontSize: 12, color: COLORS.bodyInk, lineHeight: 18 },
  confirmStopBox: {
    borderWidth: 2,
    borderColor: COLORS.coral,
    backgroundColor: COLORS.coralSoft,
    borderRadius: RADII.lg,
    padding: SPACING.md,
    gap: 10,
  },
  confirmStopTitle: { fontSize: 13.5, fontWeight: '900', color: '#9A3412', flex: 1 },
  statementBox: {
    backgroundColor: COLORS.white,
    borderRadius: RADII.md,
    padding: SPACING.md,
    gap: 4,
  },
  statLine: { fontSize: 12, color: COLORS.ink, lineHeight: 18 },
  confirmStopWarn: { fontSize: 11.5, fontWeight: '700', color: '#9A3412', lineHeight: 17 },
  confirmBtnRow: { flexDirection: 'row', gap: 8 },
  cancelBtn: {
    backgroundColor: COLORS.white,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADII.md,
    paddingHorizontal: 16,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cancelBtnText: { fontSize: 12.5, fontWeight: '700', color: COLORS.bodyInk },
  guardSimWrap: { borderTopWidth: 1, borderTopColor: COLORS.borderLight, paddingTop: 10, gap: 6 },
  guardChips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  guardChip: {
    backgroundColor: COLORS.surfaceSoft,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADII.pill,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  guardChipText: { fontSize: 11, fontWeight: '700', color: COLORS.ink },
});
