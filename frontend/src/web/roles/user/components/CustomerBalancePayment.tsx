import { useCallback, useEffect, useRef, useState } from 'react';
import { formatVnd, marketplaceApi } from '@shared/api/marketplaceApi';
import type { BookingPaymentStatus, CheckoutProvider } from '@shared/types/marketplace';
import { CheckoutPaymentQr } from './CheckoutPaymentQr';
import { ActionButton } from '@shared/components/ui/FairwayControls';
import { InlineAlertBanner } from '@shared/components/ui/SystemToast';
import { PaymentMethodLogo } from '@shared/components/ui/PaymentMethodLogo';
import { describeSystemError } from '@shared/utils/systemMessages';

const BALANCE_PROVIDER_LABELS: Record<CheckoutProvider, string> = {
  VIETQR_NAPAS: 'VietQR',
  MOMO_WALLET: 'Ví MoMo',
  VNPAY_ESCROW: 'Cổng VNPAY',
};

const PENDING_REFRESH_MS = 2_000;
const REVIEW_REFRESH_MS = 15_000;
const LATE_NOTICE_WINDOW_MS = 2 * 60_000;

function isPaidInFull(status: BookingPaymentStatus | null) {
  return status?.paymentStatus === 'VERIFIED' && status.remainingAtVenue === 0;
}

export function CustomerBalancePayment({ reservationId }: { reservationId: string }) {
  const [payment, setPayment] = useState<BookingPaymentStatus | null>(null);
  const [statusError, setStatusError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [selectedProvider, setSelectedProvider] = useState<CheckoutProvider>('VIETQR_NAPAS');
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
  const refreshInterval = balance?.state === 'PENDING' ? PENDING_REFRESH_MS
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
          setStatusError(error instanceof Error ? error.message : 'Chưa tải được thông tin thanh toán.');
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

  const availableProviders: CheckoutProvider[] =
    balance?.availableProviders && balance.availableProviders.length > 0
      ? balance.availableProviders
      : ['VIETQR_NAPAS'];

  useEffect(() => {
    if (availableProviders.length > 0 && !availableProviders.includes(selectedProvider)) {
      setSelectedProvider(availableProviders[0]);
    }
  }, [availableProviders, selectedProvider]);

  const startBalancePayment = async (targetProvider: CheckoutProvider = selectedProvider) => {
    if (createRequest.current) return;
    const request = new AbortController();
    createRequest.current = request;
    setActionError(null);
    setBusy(true);
    try {
      if (targetProvider === 'MOMO_WALLET') {
        const status = await marketplaceApi.createMoMoBalance(reservationId, request.signal);
        if (!request.signal.aborted) acceptStatus(status);
      } else if (targetProvider === 'VNPAY_ESCROW') {
        await marketplaceApi.createVnPayBalance(reservationId, request.signal);
        if (!request.signal.aborted) {
          const status = await marketplaceApi.getBookingPaymentStatus(reservationId, request.signal);
          if (!request.signal.aborted) acceptStatus(status);
        }
      } else {
        const status = await marketplaceApi.createVietQrBalance(reservationId, request.signal);
        if (!request.signal.aborted) acceptStatus(status);
      }
    } catch (error) {
      if (!request.signal.aborted) {
        setActionError(describeSystemError(error, 'Chưa tạo được giao dịch thanh toán phần còn lại.').message);
      }
    } finally {
      createRequest.current = null;
      if (!request.signal.aborted) setBusy(false);
    }
  };

  const error = statusError || (balance?.qr ? null : actionError);
  const paidInFull = isPaidInFull(payment);
  if (!balance && !error && !paidInFull) return null;

  const activeProvider: CheckoutProvider = balance?.provider ?? selectedProvider;

  return (
    <section aria-label="Thanh toán phần còn lại" className="mt-4 space-y-3 rounded-2xl border border-[#16422C]/20 bg-[#F5F9F5] p-3.5 sm:p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 className="text-sm font-semibold text-[#16422C]">Thanh toán phần còn lại (qua Ký quỹ Escrow)</h4>
        {balance && (
          <span className="text-xs font-bold tabular-nums text-[#0F172A]">{formatVnd(balance.amount)}</span>
        )}
      </div>
      {error && (
        <InlineAlertBanner
          kind="warning"
          message={error}
          actionLabel="Kiểm tra lại"
          onAction={() => setRevision(value => value + 1)}
        />
      )}
      {paidInFull && <p role="status" className="text-xs font-medium text-[#16422C]">Đã thanh toán đủ 100% tiền sân qua Ký quỹ.</p>}
      {balance?.state === 'AVAILABLE' && (
        <div className="space-y-2.5">
          {availableProviders.length > 1 && (
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              {availableProviders.map((code) => {
                const active = selectedProvider === code;
                return (
                  <button
                    key={code}
                    type="button"
                    disabled={busy}
                    aria-pressed={active}
                    onClick={() => setSelectedProvider(code)}
                    className={`flex items-center gap-2 rounded-xl border px-3 py-2 text-left text-xs font-semibold transition cursor-pointer ${
                      active
                        ? 'border-[#16422C] bg-white text-[#16422C] ring-1 ring-[#16422C]/25'
                        : 'border-neutral-200 bg-white/70 text-neutral-700 hover:border-neutral-300'
                    }`}
                  >
                    <PaymentMethodLogo code={code} size={22} />
                    <span>{BALANCE_PROVIDER_LABELS[code]}</span>
                  </button>
                );
              })}
            </div>
          )}
          <ActionButton variant="forest" size="sm" disabled={busy} onClick={() => void startBalancePayment()}>
            {busy
              ? 'Đang khởi tạo...'
              : selectedProvider === 'VNPAY_ESCROW'
                ? `Thanh toán qua VNPAY · ${formatVnd(balance.amount)}`
                : `Tạo mã ${BALANCE_PROVIDER_LABELS[selectedProvider]} · ${formatVnd(balance.amount)}`}
          </ActionButton>
        </div>
      )}
      {balance?.state === 'PENDING' && (
        <div className="space-y-2">
          <p role="status" className="text-xs text-neutral-700">
            {balance.qr
              ? `Đang chờ ${BALANCE_PROVIDER_LABELS[activeProvider]} xác nhận thanh toán. Trạng thái sẽ tự cập nhật.`
              : 'Chưa tải được mã. Đang kiểm tra trạng thái với hệ thống.'}
          </p>
          {availableProviders.filter((code) => code !== activeProvider).length > 0 && (
            <div className="flex flex-wrap items-center gap-2 text-[11px]">
              <span className="text-neutral-500">Đổi sang cổng khác:</span>
              {availableProviders
                .filter((code) => code !== activeProvider)
                .map((code) => (
                  <button
                    key={code}
                    type="button"
                    disabled={busy}
                    onClick={() => {
                      setSelectedProvider(code);
                      void startBalancePayment(code);
                    }}
                    className="rounded-full border border-neutral-300 bg-white px-2.5 py-1 font-semibold text-[#0F172A] hover:border-[#16422C]"
                  >
                    {BALANCE_PROVIDER_LABELS[code]}
                  </button>
                ))}
            </div>
          )}
        </div>
      )}
      {balance?.state === 'REVIEW_REQUIRED' && (
        <p role="alert" className="text-xs text-amber-900">Khoản chuyển đang được đối soát. Vui lòng chờ trước khi chuyển lại.</p>
      )}
      {balance?.qr && balance.reference && (
        <CheckoutPaymentQr qr={balance.qr} provider={activeProvider} amount={balance.amount}
          reference={balance.reference} isBalance />
      )}
    </section>
  );
}
