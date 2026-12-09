import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { formatVnd, marketplaceApi } from '@shared/api/marketplaceApi';
import type { BookingPaymentStatus, CheckoutProvider } from '@shared/types/marketplace';
import { CheckoutPaymentQr } from './CheckoutPaymentQr';
import { PaymentSagaNotice } from '@shared/components/ui/PaymentSagaNotice';
import { ActionButton } from '@shared/components/ui/FairwayControls';
import { InlineAlertBanner } from '@shared/components/ui/SystemToast';
import { describeSystemError } from '@shared/utils/systemMessages';

const PENDING_REFRESH_MS = 2_000;
const REVIEW_REFRESH_MS = 15_000;
const LATE_NOTICE_WINDOW_MS = 2 * 60_000;

function isPaidInFull(status: BookingPaymentStatus | null) {
  return status?.paymentStatus === 'VERIFIED' && status.remainingAtVenue === 0;
}

export function CustomerBalancePayment({ reservationId }: { reservationId: string }) {
  const { t, i18n } = useTranslation();
  const providerLabel = (code: string) => t(`userExtra.balancePay.providers.${code}`);
  const [payment, setPayment] = useState<BookingPaymentStatus | null>(null);
  const [statusError, setStatusError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [revision, setRevision] = useState(0);
  const createRequest = useRef<AbortController | null>(null);
  const notified = useRef(false);
  const watchUntil = useRef(0);
  const acceptStatus = useCallback((status: BookingPaymentStatus) => {
    const expiresAt = status.balancePayment?.qr?.holdUntil;
    if (expiresAt) watchUntil.current = Date.parse(expiresAt) + LATE_NOTICE_WINDOW_MS;
    setPayment(status);
    if (!notified.current && isPaidInFull(status)) {
      notified.current = true;
      window.dispatchEvent(new CustomEvent('arenapulse:balance-updated', { detail: status }));
    }
  }, []);

  useEffect(() => () => createRequest.current?.abort(), []);

  const balance = payment?.balancePayment;
  const watchingLateNotice = payment?.reservationStatus === 'CONFIRMED' && payment.remainingAtVenue > 0
    && Date.now() < watchUntil.current;
  const sagaPending = payment?.saga?.purpose === 'BALANCE' && !['BOOKING_CONFIRMED','REFUNDED','EXPIRED_UNPAID','CANCELLED_UNPAID'].includes(payment.saga.state);
  const refreshInterval = sagaPending || balance?.state === 'PENDING' ? PENDING_REFRESH_MS
    : balance?.state === 'REVIEW_REQUIRED' || watchingLateNotice ? REVIEW_REFRESH_MS : null;

  useEffect(() => {
    if (busy) return;
    const controller = new AbortController();
    let delay = refreshInterval ?? PENDING_REFRESH_MS;
    let timer: number | undefined;
    let inFlight = false;
    const refresh = async () => {
      if (controller.signal.aborted || document.hidden || inFlight || notified.current) return;
      window.clearTimeout(timer);
      inFlight = true;
      try {
        const status = await marketplaceApi.getBookingPaymentStatus(reservationId, controller.signal);
        if (controller.signal.aborted) return;
        setStatusError(null);
        acceptStatus(status);
        delay = refreshInterval ?? PENDING_REFRESH_MS;
      } catch (error) {
        if (!controller.signal.aborted) {
          setStatusError(error instanceof Error ? error.message : t('userExtra.balancePay.loadError'));
          delay = Math.min(delay * 2, 30_000);
        }
      } finally {
        inFlight = false;
        if (refreshInterval && !document.hidden && !controller.signal.aborted && !notified.current) {
          timer = window.setTimeout(refresh, delay);
        }
      }
    };

    void refresh();
    document.addEventListener('visibilitychange', refresh);
    return () => {
      controller.abort();
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [reservationId, refreshInterval, busy, revision, acceptStatus]);

  const availableProviders = (balance?.availableProviders ?? ['PAYOS'])
    .filter((provider) => provider === 'PAYOS');
  const transferAvailable = availableProviders.includes('PAYOS');

  const startBalancePayment = async () => {
    if (payment?.saga && !['EXPIRED_UNPAID','CANCELLED_UNPAID'].includes(payment.saga.state) && payment.saga.purpose === 'BALANCE') return;
    if (createRequest.current) return;
    const request = new AbortController();
    createRequest.current = request;
    setActionError(null);
    setBusy(true);
    try {
      const status = await marketplaceApi.createPayOsBalance(reservationId, request.signal);
      if (!request.signal.aborted) acceptStatus(status);
    } catch (error) {
      if (!request.signal.aborted) {
        setActionError(describeSystemError(error, t('userExtra.balancePay.createError')).message);
      }
    } finally {
      createRequest.current = null;
      if (!request.signal.aborted) setBusy(false);
    }
  };

  const error = statusError || (balance?.qr ? null : actionError);
  const paidInFull = isPaidInFull(payment);
  if (!balance && !error && !paidInFull && payment?.saga?.purpose !== 'BALANCE') return null;

  const activeProvider: CheckoutProvider = balance?.provider ?? 'PAYOS';

  return (
    <section aria-label={t('userExtra.balancePay.sectionAria')} className="mt-4 space-y-3 rounded-2xl border border-[#16422C]/20 bg-[#F5F9F5] p-3.5 sm:p-4">
      {payment?.saga?.purpose === 'BALANCE' && <PaymentSagaNotice status={payment.saga}
        lang={i18n.language.startsWith('en') ? 'en' : 'vi'} onRefresh={() => setRevision(value => value + 1)} refreshing={busy} />}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 className="text-sm font-semibold text-[#16422C]">{t('userExtra.balancePay.heading')}</h4>
        {balance && (
          <span className="text-xs font-bold tabular-nums text-[#0F172A]">{formatVnd(balance.amount)}</span>
        )}
      </div>
      {error && (
        <InlineAlertBanner
          kind="warning"
          message={error}
          actionLabel={t('userExtra.balancePay.retryAction')}
          onAction={() => setRevision(value => value + 1)}
        />
      )}
      {paidInFull && <p role="status" className="text-xs font-medium text-[#16422C]">{t('userExtra.balancePay.paidInFull')}</p>}
      {balance?.state === 'AVAILABLE' && transferAvailable && (
        <div className="space-y-2.5">
          <p className="text-xs text-neutral-700">{providerLabel('PAYOS')}</p>
          <ActionButton variant="forest" size="sm" disabled={busy} onClick={() => void startBalancePayment()}>
            {busy
              ? t('userExtra.balancePay.initializing')
              : t('userExtra.balancePay.createCode', { provider: providerLabel('PAYOS'), amount: formatVnd(balance.amount) })}
          </ActionButton>
        </div>
      )}
      {balance?.state === 'AVAILABLE' && !transferAvailable && (
        <p className="text-xs text-neutral-700">{t('userExtra.booking.noProvidersConfigured')}</p>
      )}
      {balance?.state === 'PENDING' && (
        <div className="space-y-2">
          <p role="status" className="text-xs text-neutral-700">
            {balance.qr
              ? t('userExtra.balancePay.waitingConfirm', { provider: providerLabel(activeProvider) })
              : t('userExtra.balancePay.checkingCode')}
          </p>
        </div>
      )}
      {balance?.state === 'REVIEW_REQUIRED' && (
        <p role="alert" className="text-xs text-amber-900">{t('userExtra.balancePay.reviewRequired')}</p>
      )}
      {balance?.qr && balance.reference && (
        <CheckoutPaymentQr qr={balance.qr} provider={activeProvider} amount={balance.amount}
          reference={balance.reference} paymentUrl={balance.paymentUrl} isBalance />
      )}
    </section>
  );
}
