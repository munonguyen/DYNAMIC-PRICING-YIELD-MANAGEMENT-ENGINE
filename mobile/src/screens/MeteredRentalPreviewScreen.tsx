import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import i18n from 'i18next';
import { useTranslation } from 'react-i18next';
import { COLORS, RADII, SPACING, TYPOGRAPHY } from '@/theme';
import {
  CustomerMeteredRentalView,
  formatVnd,
  isRentalSettledPhase,
  LessorMeteredSettingsCard,
  StaffMeteredTerminal,
  type LessorMeteredSettings,
  type MeteredRentalView,
  type StaffActionKind,
  type StaffTerminalState,
} from '@/components/metered-rental';

// PREVIEW FIXTURE ONLY — never export or use client-computed settlement in production.
function buildFixtureStopStatementPreview(
  rental: MeteredRentalView,
  stoppedAtIso: string,
): MeteredRentalView {
  const startMs = rental.startedAt ? Date.parse(rental.startedAt) : Date.parse(stoppedAtIso);
  const stopMs = Date.parse(stoppedAtIso);
  const elapsedFromServer =
    !Number.isNaN(startMs) && !Number.isNaN(stopMs)
      ? Math.max(0, Math.round((stopMs - startMs) / 1000))
      : rental.billableSeconds ?? 0;
  const unit = Math.max(60, rental.billingUnitSeconds || 60);
  const minBillable = Math.max(unit, rental.minimumBillableSeconds || 60);
  const safeElapsed = Math.max(minBillable, elapsedFromServer);
  const billableSeconds = Math.ceil(safeElapsed / unit) * unit;
  const grossAmount = Math.round((billableSeconds * rental.hourlyRate) / 3600);

  const voucherUsable =
    rental.voucher &&
    (rental.voucher.status === 'RESERVED' || rental.voucher.status === 'APPLIED');
  const evaluatedVoucher = voucherUsable
    ? evaluateFixtureVoucher(rental.voucher!.code, grossAmount)
    : null;
  const discountAmount = evaluatedVoucher
    ? Math.min(evaluatedVoucher.discountAmount, grossAmount)
    : 0;

  const amountDue = Math.max(0, grossAmount - discountAmount);
  const additionalDue = Math.max(0, amountDue - rental.prepaidAmount);
  const refundDue = Math.max(0, rental.prepaidAmount - amountDue);

  return {
    ...rental,
    phase: 'COMPLETED',
    serverTime: stoppedAtIso,
    stoppedAt: stoppedAtIso,
    billableSeconds,
    grossAmount,
    discountAmount,
    amountDue,
    additionalDue,
    refundDue,
    refundStatus: refundDue > 0 ? 'DUE' : 'NONE',
    voucher:
      rental.voucher && voucherUsable
        ? discountAmount > 0
          ? {
              ...rental.voucher,
              status: 'APPLIED',
              message: i18n.t('meteredPreview.voucherAppliedAlert', {
                code: rental.voucher.code,
                discount: formatVnd(discountAmount),
              }),
            }
          : {
              ...rental.voucher,
              status: 'INELIGIBLE',
              message: i18n.t('meteredPreview.voucherNotEligibleAlert', {
                gross: formatVnd(grossAmount),
                code: rental.voucher.code,
              }),
            }
        : rental.voucher,
  };
}

type ScenarioId =
  | 'BOOKING_4H_PENDING'
  | 'READY_VERIFIED'
  | 'ACTIVE_WARNING'
  | 'COMPLETED_DUE'
  | 'COMPLETED_PROCESSING'
  | 'COMPLETED_VERIFIED'
  | 'REVIEW_FAILED';

type RoleView = 'ALL' | 'CUSTOMER' | 'STAFF' | 'LESSOR';

const BASE_START_ISO = '2026-12-01T14:00:00.000Z';
const CAP_4H_END_ISO = '2026-12-01T18:00:00.000Z';
const STOP_3H_ISO = '2026-12-01T17:00:00.000Z';

function buildScenarioRental(id: ScenarioId): MeteredRentalView {
  const base: MeteredRentalView = {
    reservationId: 'MTR-20261201-01',
    courtName: i18n.t('meteredPreview.fixtureCourtName'),
    venueName: i18n.t('meteredPreview.fixtureVenueName'),
    customerName: i18n.t('meteredPreview.fixtureCustomerName'),
    contactVerified: true,
    phase: 'READY',
    fundingState: 'VERIFIED',
    serverTime: '2026-12-01T17:00:00.000Z',
    scheduledStartAt: BASE_START_ISO,
    startedAt: null,
    stoppedAt: null,
    reservedUntil: CAP_4H_END_ISO,
    hourlyRate: 100000,
    billingUnitSeconds: 60,
    minimumBillableSeconds: 60,
    billableSeconds: 0,
    prepaidAmount: 400000,
    grossAmount: 0,
    discountAmount: 0,
    amountDue: 0,
    additionalDue: 0,
    refundDue: 0,
    refundStatus: 'NONE',
    voucher: null,
  };

  switch (id) {
    case 'BOOKING_4H_PENDING':
      return {
        ...base,
        phase: 'AWAITING_PREPAYMENT',
        fundingState: 'PENDING',
        pendingTopUpAmount: 400000,
        prepaidAmount: 0,
        grossAmount: 300000,
        discountAmount: 50000,
        amountDue: 250000,
        voucher: {
          code: 'ARENA50',
          status: 'RESERVED',
          sponsor: 'PLATFORM',
          message: i18n.t('meteredPreview.voucherHoldReady'),
        },
      };
    case 'READY_VERIFIED':
      return {
        ...base,
        serverTime: BASE_START_ISO,
        phase: 'READY',
        fundingState: 'VERIFIED',
        prepaidAmount: 400000,
        voucher: {
          code: 'ARENA50',
          status: 'RESERVED',
          sponsor: 'PLATFORM',
          message: i18n.t('meteredPreview.voucherHoldActive'),
        },
      };
    case 'ACTIVE_WARNING':
      return {
        ...base,
        phase: 'ACTIVE',
        fundingState: 'VERIFIED',
        serverTime: '2026-12-01T17:30:00.000Z',
        startedAt: BASE_START_ISO,
        billableSeconds: 12600,
        prepaidAmount: 400000,
        grossAmount: 350000,
        discountAmount: 50000,
        amountDue: 300000,
        voucher: {
          code: 'ARENA50',
          status: 'RESERVED',
          sponsor: 'PLATFORM',
          message: i18n.t('meteredPreview.voucherHoldEstimated'),
        },
      };
    case 'COMPLETED_DUE':
      return {
        ...base,
        phase: 'COMPLETED',
        fundingState: 'VERIFIED',
        startedAt: BASE_START_ISO,
        stoppedAt: STOP_3H_ISO,
        billableSeconds: 10800,
        prepaidAmount: 400000,
        grossAmount: 300000,
        discountAmount: 50000,
        amountDue: 250000,
        additionalDue: 0,
        refundDue: 150000,
        refundStatus: 'DUE',
        voucher: {
          code: 'ARENA50',
          status: 'APPLIED',
          sponsor: 'PLATFORM',
          message: i18n.t('meteredPreview.voucherAppliedStop'),
        },
      };
    case 'COMPLETED_PROCESSING':
      return {
        ...buildScenarioRental('COMPLETED_DUE'),
        refundStatus: 'PROCESSING',
      };
    case 'COMPLETED_VERIFIED':
      return {
        ...buildScenarioRental('COMPLETED_DUE'),
        refundStatus: 'VERIFIED',
      };
    case 'REVIEW_FAILED':
      return {
        ...buildScenarioRental('COMPLETED_DUE'),
        phase: 'REVIEW_REQUIRED',
        refundStatus: 'FAILED',
      };
  }
}

const SCENARIO_BUTTONS: ScenarioId[] = [
  'BOOKING_4H_PENDING',
  'READY_VERIFIED',
  'ACTIVE_WARNING',
  'COMPLETED_DUE',
  'COMPLETED_PROCESSING',
  'COMPLETED_VERIFIED',
  'REVIEW_FAILED',
];

function evaluateFixtureVoucher(
  code: string,
  grossAmount: number,
): { discountAmount: number; voucher: MeteredRentalView['voucher'] } {
  const cleaned = code.trim().toUpperCase();
  if (cleaned === 'ARENA50') {
    const basis = grossAmount > 0 ? grossAmount : 300000;
    if (basis < 200000) {
      return {
        discountAmount: 0,
        voucher: {
          code: cleaned,
          status: 'INELIGIBLE',
          sponsor: 'PLATFORM',
          message: i18n.t('meteredPreview.evalMinSpend'),
        },
      };
    }
    return {
      discountAmount: 50000,
      voucher: {
        code: cleaned,
        status: 'RESERVED',
        sponsor: 'PLATFORM',
        message: i18n.t('meteredPreview.evalValidPreview'),
      },
    };
  }
  if (cleaned === 'OLD50') {
    return {
      discountAmount: 0,
      voucher: {
        code: cleaned,
        status: 'EXPIRED',
        sponsor: 'VENUE',
        message: i18n.t('meteredPreview.evalExpired'),
      },
    };
  }
  if (cleaned === 'VIP300K') {
    return {
      discountAmount: 0,
      voucher: {
        code: cleaned,
        status: 'INELIGIBLE',
        sponsor: 'VENUE',
        message: i18n.t('meteredPreview.evalMinVip'),
      },
    };
  }
  return {
    discountAmount: 0,
    voucher: {
      code: cleaned,
      status: 'INVALID',
      sponsor: 'PLATFORM',
      message: i18n.t('meteredPreview.evalNotFound', { code: cleaned }),
    },
  };
}

export const MeteredRentalPreviewScreen: React.FC = () => {
  const { t } = useTranslation();
  const [scenario, setScenario] = useState<ScenarioId | null>('COMPLETED_DUE');
  const [roleView, setRoleView] = useState<RoleView>('ALL');
  const [capHours, setCapHours] = useState<number>(4);
  const [rental, setRental] = useState<MeteredRentalView>(() => buildScenarioRental('COMPLETED_DUE'));
  const [draftVoucher, setDraftVoucher] = useState<string>('ARENA50');
  const [activeDisplaySeconds, setActiveDisplaySeconds] = useState<number>(12600);
  const [terminal, setTerminal] = useState<StaffTerminalState>({
    selectedAction: null,
    awaitingConfirmation: false,
    isSubmitting: false,
  });
  const [lessorSettings, setLessorSettings] = useState<LessorMeteredSettings>({
    bookingMode: 'METERED',
    hourlyRate: 100000,
    billingUnitSeconds: 60,
    minimumBillableSeconds: 60,
    maxDurationMinutes: 240,
    hardEndCapTime: '01:00',
    requireVerifiedPrepayment: true,
  });

  const epochRef = useRef<number>(0);
  const voucherTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (rental.phase !== 'ACTIVE') return;
    const timer = setInterval(() => {
      setActiveDisplaySeconds((prev) => prev + 1);
    }, 1000);
    return () => clearInterval(timer);
  }, [rental.phase]);

  useEffect(() => {
    return () => {
      if (voucherTimerRef.current) clearTimeout(voucherTimerRef.current);
    };
  }, []);

  const stopStatementPreview = useMemo(
    () =>
      buildFixtureStopStatementPreview(
        rental,
        rental.phase === 'ACTIVE' ? rental.serverTime : STOP_3H_ISO,
      ),
    [rental],
  );

  const selectScenario = (next: ScenarioId) => {
    epochRef.current += 1;
    if (voucherTimerRef.current) clearTimeout(voucherTimerRef.current);
    const built = buildScenarioRental(next);
    setScenario(next);
    setRental(built);
    setCapHours(4);
    setDraftVoucher(built.voucher?.code || '');
    setActiveDisplaySeconds(built.billableSeconds ?? 0);
    setTerminal({ selectedAction: null, awaitingConfirmation: false, isSubmitting: false });
  };

  const handleCapHoursChange = (hours: number) => {
    if (rental.phase !== 'AWAITING_PREPAYMENT' || rental.fundingState === 'VERIFIED') {
      return;
    }
    setCapHours(hours);
    const nextCapPrepay = hours * rental.hourlyRate;
    const startMs = Date.parse(rental.scheduledStartAt);
    const nextReservedUntil = Number.isNaN(startMs)
      ? rental.reservedUntil
      : new Date(startMs + hours * 3600_000).toISOString();
    setRental((prev) => ({
      ...prev,
      reservedUntil: nextReservedUntil,
      pendingTopUpAmount: prev.fundingState === 'PENDING' ? nextCapPrepay : undefined,
    }));
  };

  const handleDraftVoucherChange = (nextCode: string) => {
    if (isRentalSettledPhase(rental.phase)) return;
    epochRef.current += 1;
    if (voucherTimerRef.current) clearTimeout(voucherTimerRef.current);
    setDraftVoucher(nextCode);
    if (rental.voucher && nextCode.trim().toUpperCase() !== rental.voucher.code) {
      setRental((prev) => ({
        ...prev,
        discountAmount: 0,
        amountDue: prev.grossAmount,
        voucher: null,
      }));
    }
  };

  const handleApplyVoucher = (code: string) => {
    if (isRentalSettledPhase(rental.phase)) return;
    if (voucherTimerRef.current) clearTimeout(voucherTimerRef.current);
    epochRef.current += 1;
    const requestEpoch = epochRef.current;
    const cleaned = code.trim().toUpperCase();
    setDraftVoucher(cleaned);
    setRental((prev) => ({
      ...prev,
      discountAmount: 0,
      amountDue: prev.grossAmount,
      voucher: {
        code: cleaned,
        status: 'CHECKING',
        sponsor: 'PLATFORM',
        message: t('meteredPreview.evalChecking'),
      },
    }));

    voucherTimerRef.current = setTimeout(() => {
      if (epochRef.current !== requestEpoch) return;
      setRental((prev) => {
        if (isRentalSettledPhase(prev.phase)) return prev;
        const res = evaluateFixtureVoucher(cleaned, prev.grossAmount);
        const amountDue = Math.max(0, prev.grossAmount - res.discountAmount);
        return {
          ...prev,
          discountAmount: res.discountAmount,
          amountDue,
          voucher: res.voucher,
        };
      });
    }, 350);
  };

  const handleRemoveVoucher = () => {
    if (isRentalSettledPhase(rental.phase)) return;
    epochRef.current += 1;
    if (voucherTimerRef.current) clearTimeout(voucherTimerRef.current);
    setDraftVoucher('');
    setRental((prev) => ({
      ...prev,
      discountAmount: 0,
      amountDue: prev.grossAmount,
      voucher: null,
    }));
  };

  const handleStaffRequest = (action: StaffActionKind) => {
    if (terminal.isSubmitting || terminal.wrongVenueError || terminal.offlineError) return;
    if (
      action === 'START' &&
      (rental.phase !== 'READY' || rental.fundingState !== 'VERIFIED' || rental.contactVerified !== true)
    ) {
      return;
    }
    if (action === 'STOP' && rental.phase !== 'ACTIVE') return;

    setTerminal((prev) => ({
      ...prev,
      selectedAction: action,
      awaitingConfirmation: true,
      duplicateBlockedMessage: null,
    }));
  };

  const handleStaffConfirm = (action: StaffActionKind) => {
    if (terminal.isSubmitting || terminal.wrongVenueError || terminal.offlineError) return;
    if (
      action === 'START' &&
      (rental.phase !== 'READY' || rental.fundingState !== 'VERIFIED' || rental.contactVerified !== true)
    ) {
      return;
    }
    if (action === 'STOP' && rental.phase !== 'ACTIVE') return;

    epochRef.current += 1;
    const requestEpoch = epochRef.current;
    setTerminal((prev) => ({ ...prev, isSubmitting: true }));

    setTimeout(() => {
      if (epochRef.current !== requestEpoch) return;
      if (action === 'START') {
        setRental((prev) => ({
          ...prev,
          phase: 'ACTIVE',
          startedAt: prev.serverTime,
          billableSeconds: 0,
          grossAmount: 0,
          discountAmount: 0,
          amountDue: 0,
          additionalDue: 0,
          refundDue: 0,
          refundStatus: 'NONE',
        }));
        setActiveDisplaySeconds(0);
        setScenario(null);
      } else {
        setRental((prev) =>
          buildFixtureStopStatementPreview(
            prev,
            prev.phase === 'ACTIVE' ? prev.serverTime : STOP_3H_ISO,
          ),
        );
        setScenario(null);
      }
      setTerminal({ selectedAction: null, awaitingConfirmation: false, isSubmitting: false });
    }, 250);
  };

  const handleGuardDemo = (kind: 'INSUFFICIENT' | 'WRONG_VENUE' | 'OFFLINE' | 'DUPLICATE' | 'CLEAR') => {
    if (kind === 'CLEAR') {
      setTerminal({ selectedAction: null, awaitingConfirmation: false, isSubmitting: false });
      setRental((prev) => ({
        ...prev,
        fundingState: 'VERIFIED',
        prepaidAmount: capHours * prev.hourlyRate,
      }));
      return;
    }
    if (kind === 'INSUFFICIENT') {
      setRental((prev) => ({ ...prev, phase: 'READY', fundingState: 'INSUFFICIENT', prepaidAmount: 50000 }));
      return;
    }
    if (kind === 'WRONG_VENUE') {
      setTerminal((prev) => ({
        ...prev,
        awaitingConfirmation: false,
        wrongVenueError: t('meteredPreview.wrongVenueError'),
      }));
      return;
    }
    if (kind === 'OFFLINE') {
      setTerminal((prev) => ({
        ...prev,
        offlineError: t('meteredPreview.offlineError'),
      }));
      return;
    }
    setTerminal((prev) => ({
      ...prev,
      duplicateBlockedMessage: t('meteredPreview.duplicateBlocked'),
    }));
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.previewBanner}>
        <Text style={styles.previewBannerText}>
          {t('meteredPreview.previewBadge')}
        </Text>
      </View>

      <ScrollView contentContainerStyle={styles.scrollContent}>
        <View style={styles.controlDeck}>
          <Text style={styles.deckTitle}>{t('meteredPreview.deckTitle')}</Text>
          <Text style={styles.deckSub}>
            {t('meteredPreview.deckSubtitle')}
          </Text>

          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipsRow}>
            {(['ALL', 'CUSTOMER', 'STAFF', 'LESSOR'] as const).map((roleId) => (
              <Pressable
                key={roleId}
                onPress={() => setRoleView(roleId)}
                style={[styles.roleChip, roleView === roleId && styles.roleChipActive]}
              >
                <Text style={[styles.roleChipText, roleView === roleId && { color: COLORS.white }]}>
                  {t(`meteredPreview.roles.${roleId}`)}
                </Text>
              </Pressable>
            ))}
          </ScrollView>

          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipsRow}>
            {SCENARIO_BUTTONS.map((scenarioId) => (
              <Pressable
                key={scenarioId}
                onPress={() => selectScenario(scenarioId)}
                style={[styles.scenChip, scenario === scenarioId && styles.scenChipActive]}
              >
                <Text style={[styles.scenChipText, scenario === scenarioId && { color: COLORS.white }]}>
                  {t(`meteredPreview.scenarios.${scenarioId}`)}
                </Text>
              </Pressable>
            ))}
          </ScrollView>
        </View>

        {(roleView === 'ALL' || roleView === 'CUSTOMER') && (
          <CustomerMeteredRentalView
            rental={rental}
            capHours={capHours}
            onCapHoursChange={handleCapHoursChange}
            draftVoucherCode={draftVoucher}
            onDraftVoucherCodeChange={handleDraftVoucherChange}
            onApplyVoucher={handleApplyVoucher}
            onRemoveVoucher={handleRemoveVoucher}
            onQuickSelectSampleVoucher={handleApplyVoucher}
            displayElapsedSeconds={activeDisplaySeconds}
            onOpenStaffEndFlow={() => {
              setRoleView('ALL');
              handleStaffRequest('STOP');
            }}
            isPreview
          />
        )}

        {(roleView === 'ALL' || roleView === 'STAFF') && (
          <StaffMeteredTerminal
            rental={rental}
            terminal={terminal}
            stopPreviewRental={stopStatementPreview}
            onRequestAction={handleStaffRequest}
            onCancelConfirmation={() =>
              setTerminal((prev) => ({ ...prev, awaitingConfirmation: false, selectedAction: null }))
            }
            onConfirmAction={handleStaffConfirm}
            onTriggerGuardDemo={handleGuardDemo}
            isPreview
          />
        )}

        {(roleView === 'ALL' || roleView === 'LESSOR') && (
          <LessorMeteredSettingsCard
            settings={lessorSettings}
            onChange={setLessorSettings}
            isPreview
          />
        )}
      </ScrollView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: COLORS.canvas },
  previewBanner: {
    backgroundColor: '#FEF3C7',
    borderBottomWidth: 1,
    borderBottomColor: COLORS.amberBorder,
    paddingHorizontal: SPACING.lg,
    paddingVertical: SPACING.sm + 2,
  },
  previewBannerText: {
    fontSize: 12,
    fontWeight: '900',
    color: COLORS.amberText,
    textAlign: 'center',
  },
  scrollContent: {
    padding: SPACING.lg,
    gap: SPACING.md,
    paddingBottom: 40,
  },
  controlDeck: {
    backgroundColor: COLORS.white,
    borderRadius: RADII.xl,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: SPACING.lg,
    gap: SPACING.sm,
  },
  deckTitle: { ...TYPOGRAPHY.screenTitle, color: COLORS.ink },
  deckSub: { fontSize: 12, color: COLORS.muted },
  chipsRow: { gap: 6, paddingVertical: 2 },
  roleChip: {
    backgroundColor: COLORS.surfaceSoft,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADII.pill,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  roleChipActive: { backgroundColor: COLORS.forest, borderColor: COLORS.forest },
  roleChipText: { fontSize: 12, fontWeight: '800', color: COLORS.ink },
  scenChip: {
    backgroundColor: COLORS.surfaceSoft,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADII.md,
    paddingHorizontal: 11,
    paddingVertical: 6,
  },
  scenChipActive: { backgroundColor: COLORS.sky, borderColor: COLORS.sky },
  scenChipText: { fontSize: 11.5, fontWeight: '700', color: COLORS.ink },
});
