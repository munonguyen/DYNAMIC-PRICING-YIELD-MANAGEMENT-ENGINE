import React, { StrictMode, useEffect, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { useTranslation } from 'react-i18next';
import i18n from '@shared/i18n';
import '../index.css';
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
} from '../shared/components/metered-rental';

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
              message: i18n.t('sharedExtra.metered.preview.voucherAppliedMsg', {
                code: rental.voucher.code,
                amount: formatVnd(discountAmount),
              }),
            }
          : {
              ...rental.voucher,
              status: 'INELIGIBLE',
              message: i18n.t('sharedExtra.metered.preview.voucherIneligibleMsg', {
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

// Canonical UTC timestamps representing 21:00 Asia/Ho_Chi_Minh on 2026-12-01 (14:00:00Z)
// spanning past midnight to 00:00 (17:00:00Z) and 01:00 (18:00:00Z) on 2026-12-02.
const BASE_START_ISO = '2026-12-01T14:00:00.000Z'; // 21:00 UTC+7
const CAP_4H_END_ISO = '2026-12-01T18:00:00.000Z'; // 01:00 UTC+7 next day
const STOP_3H_ISO = '2026-12-01T17:00:00.000Z'; // 00:00 UTC+7 next day

function buildScenarioRental(id: ScenarioId): MeteredRentalView {
  const base: MeteredRentalView = {
    reservationId: 'MTR-20261201-01',
    courtName: i18n.t('sharedExtra.metered.preview.sampleCourtName'),
    venueName: i18n.t('sharedExtra.metered.preview.sampleVenueName'),
    customerName: i18n.t('sharedExtra.metered.preview.sampleCustomerName'),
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
          message: i18n.t('sharedExtra.metered.preview.bookingPendingVoucherMsg'),
        },
      };
    case 'READY_VERIFIED':
      return {
        ...base,
        serverTime: BASE_START_ISO,
        phase: 'READY',
        fundingState: 'VERIFIED',
        prepaidAmount: 400000,
        grossAmount: 0,
        discountAmount: 0,
        amountDue: 0,
        voucher: {
          code: 'ARENA50',
          status: 'RESERVED',
          sponsor: 'PLATFORM',
          message: i18n.t('sharedExtra.metered.preview.readyVoucherMsg'),
        },
      };
    case 'ACTIVE_WARNING':
      return {
        ...base,
        phase: 'ACTIVE',
        fundingState: 'VERIFIED',
        serverTime: '2026-12-01T17:30:00.000Z', // 00:30 UTC+7 (3h30m elapsed)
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
          message: i18n.t('sharedExtra.metered.preview.activeVoucherMsg'),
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
          message: i18n.t('sharedExtra.metered.preview.completedVoucherMsg'),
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

const SCENARIO_BUTTONS: Array<{ id: ScenarioId; labelKey: string }> = [
  { id: 'BOOKING_4H_PENDING', labelKey: 'sharedExtra.metered.preview.scenario1' },
  { id: 'READY_VERIFIED', labelKey: 'sharedExtra.metered.preview.scenario2' },
  { id: 'ACTIVE_WARNING', labelKey: 'sharedExtra.metered.preview.scenario3' },
  { id: 'COMPLETED_DUE', labelKey: 'sharedExtra.metered.preview.scenario4' },
  { id: 'COMPLETED_PROCESSING', labelKey: 'sharedExtra.metered.preview.scenario5' },
  { id: 'COMPLETED_VERIFIED', labelKey: 'sharedExtra.metered.preview.scenario6' },
  { id: 'REVIEW_FAILED', labelKey: 'sharedExtra.metered.preview.scenario7' },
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
          message: i18n.t('sharedExtra.metered.preview.arena50IneligibleMsg'),
        },
      };
    }
    return {
      discountAmount: 50000,
      voucher: {
        code: cleaned,
        status: 'RESERVED',
        sponsor: 'PLATFORM',
        message: i18n.t('sharedExtra.metered.preview.arena50ReservedMsg'),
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
        message: i18n.t('sharedExtra.metered.preview.old50ExpiredMsg'),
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
        message: i18n.t('sharedExtra.metered.preview.vip300kIneligibleMsg'),
      },
    };
  }
  return {
    discountAmount: 0,
    voucher: {
      code: cleaned,
      status: 'INVALID',
      sponsor: 'PLATFORM',
      message: i18n.t('sharedExtra.metered.preview.invalidVoucherMsg', { code: cleaned }),
    },
  };
}

export const MeteredRentalPreviewApp: React.FC = () => {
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
  const voucherTimerRef = useRef<number | null>(null);

  useEffect(() => {
    if (rental.phase !== 'ACTIVE') return;
    const timer = window.setInterval(() => {
      setActiveDisplaySeconds((prev) => prev + 1);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [rental.phase]);

  useEffect(() => {
    return () => {
      if (voucherTimerRef.current) window.clearTimeout(voucherTimerRef.current);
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
    if (voucherTimerRef.current) window.clearTimeout(voucherTimerRef.current);
    const built = buildScenarioRental(next);
    setScenario(next);
    setRental(built);
    setCapHours(4);
    setDraftVoucher(built.voucher?.code || '');
    setActiveDisplaySeconds(built.billableSeconds ?? 0);
    setTerminal({
      selectedAction: null,
      awaitingConfirmation: false,
      isSubmitting: false,
    });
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
      // Never convert pending or unfunded caps into verified prepaidAmount
    }));
  };

  const handleDraftVoucherChange = (nextCode: string) => {
    if (isRentalSettledPhase(rental.phase)) return;
    epochRef.current += 1;
    if (voucherTimerRef.current) window.clearTimeout(voucherTimerRef.current);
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
    if (voucherTimerRef.current) window.clearTimeout(voucherTimerRef.current);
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
        message: t('sharedExtra.metered.preview.checkingVoucherMsg'),
      },
    }));

    voucherTimerRef.current = window.setTimeout(() => {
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
    if (voucherTimerRef.current) window.clearTimeout(voucherTimerRef.current);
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

    window.setTimeout(() => {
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
      setTerminal({
        selectedAction: null,
        awaitingConfirmation: false,
        isSubmitting: false,
      });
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
      setRental((prev) => ({
        ...prev,
        phase: 'READY',
        fundingState: 'INSUFFICIENT',
        prepaidAmount: 50000,
      }));
      return;
    }
    if (kind === 'WRONG_VENUE') {
      setTerminal((prev) => ({
        ...prev,
        awaitingConfirmation: false,
        wrongVenueError: t('sharedExtra.metered.preview.wrongVenueError'),
      }));
      return;
    }
    if (kind === 'OFFLINE') {
      setTerminal((prev) => ({
        ...prev,
        offlineError: t('sharedExtra.metered.preview.offlineError'),
      }));
      return;
    }
    setTerminal((prev) => ({
      ...prev,
      duplicateBlockedMessage: t('sharedExtra.metered.preview.duplicateBlockedMsg'),
    }));
  };

  if (!import.meta.env.DEV) {
    return (
      <main className="mx-auto max-w-xl p-6 text-center text-sm text-neutral-700">
        {t('sharedExtra.metered.preview.devOnlyNotice')}
      </main>
    );
  }

  return (
    <div className="min-h-screen w-full max-w-full overflow-x-clip bg-[#F6F7F5] text-[#0F172A]">
      {/* Mandatory Preview Banner */}
      <div className="sticky top-0 z-30 border-b border-amber-300 bg-[#FEF3C7] px-3 py-2.5 text-xs text-amber-950 shadow-2xs sm:px-4">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2">
          <div className="min-w-0 flex-1 font-bold tracking-tight">
            {t('sharedExtra.metered.preview.bannerTitle')}
          </div>
          <span className="shrink-0 rounded-full bg-amber-900 px-2.5 py-0.5 text-[10.5px] font-bold text-amber-50">
            DEV PREVIEW ONLY
          </span>
        </div>
      </div>

      <main className="mx-auto w-full max-w-6xl px-3 py-5 sm:px-6 sm:py-6 space-y-5">
        {/* Preview Control Deck */}
        <section className="min-w-0 rounded-3xl border border-neutral-200 bg-white p-4 shadow-2xs space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0">
              <h1 className="text-lg font-bold tracking-tight text-[#0F172A]">
                {t('sharedExtra.metered.preview.pageTitle')}
              </h1>
              <p className="text-xs text-neutral-500">
                {t('sharedExtra.metered.preview.pageDesc')}
              </p>
            </div>

            <div className="flex flex-wrap gap-1.5" role="tablist" aria-label={t('sharedExtra.metered.preview.roleTabsAria')}>
              {[
                { id: 'ALL' as const, label: t('sharedExtra.metered.preview.roleAll') },
                { id: 'CUSTOMER' as const, label: t('sharedExtra.metered.preview.roleCustomer') },
                { id: 'STAFF' as const, label: t('sharedExtra.metered.preview.roleStaff') },
                { id: 'LESSOR' as const, label: t('sharedExtra.metered.preview.roleLessor') },
              ].map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={roleView === tab.id}
                  onClick={() => setRoleView(tab.id)}
                  className={`cursor-pointer rounded-full px-3 py-1.5 text-xs font-semibold transition ${
                    roleView === tab.id
                      ? 'bg-[#16422C] text-white'
                      : 'border border-neutral-200 bg-[#F8FAF8] text-neutral-700 hover:border-[#16422C]'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="text-[11px] font-semibold text-neutral-500">
              {t('sharedExtra.metered.preview.scenarioPrompt')}
            </div>
            <div className="flex flex-wrap gap-1.5">
              {SCENARIO_BUTTONS.map((btn) => (
                <button
                  key={btn.id}
                  type="button"
                  onClick={() => selectScenario(btn.id)}
                  className={`max-w-full cursor-pointer rounded-xl px-3 py-1.5 text-left text-xs font-semibold transition ${
                    scenario === btn.id
                      ? 'bg-[#0E4F7E] text-white'
                      : 'border border-neutral-200 bg-[#F8FAF8] text-neutral-700 hover:border-[#0E4F7E]'
                  }`}
                >
                  {t(btn.labelKey)}
                </button>
              ))}
            </div>
          </div>
        </section>

        {/* Role Views */}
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
      </main>
    </div>
  );
};

const rootEl = document.getElementById('metered-preview-root');
if (rootEl) {
  createRoot(rootEl).render(
    <StrictMode>
      <MeteredRentalPreviewApp />
    </StrictMode>,
  );
}
