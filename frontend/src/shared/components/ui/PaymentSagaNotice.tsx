import React from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Loader2,
  RefreshCw,
  ShieldAlert,
  Wallet,
} from 'lucide-react';
import {
  formatSagaVnd,
  isKnownPaymentSagaState,
  type PaymentSagaState,
  type PaymentSagaStatus,
} from '@shared/types/paymentSaga';

export interface PaymentSagaNoticeProps {
  status: PaymentSagaStatus | null | undefined;
  lang: 'vi' | 'en';
  onRefresh?: () => void;
  refreshing?: boolean;
  className?: string;
}

type Tone = 'neutral' | 'info' | 'warning' | 'success' | 'danger';

interface StateCopy {
  tone: Tone;
  badge: { vi: string; en: string };
  title: { vi: string; en: string };
  body: { vi: string; en: string };
  doNotRepay?: boolean;
  transient?: boolean;
}

const STATE_COPY: Record<PaymentSagaState, StateCopy> = {
  LINK_CREATING: {
    tone: 'info',
    badge: { vi: 'Đang khởi tạo thanh toán', en: 'Preparing payment' },
    title: {
      vi: 'Đang tạo liên kết thanh toán',
      en: 'Preparing your payment link',
    },
    body: {
      vi: 'Hệ thống đang khởi tạo yêu cầu thanh toán. Chưa có khoản tiền nào được ghi nhận; vui lòng chờ giây lát và không mở nhiều giao dịch cùng lúc.',
      en: 'Setting up your payment request. No payment has been recorded yet; please wait a moment and do not start duplicate transfers.',
    },
    transient: true,
  },
  AWAITING_PAYMENT: {
    tone: 'neutral',
    badge: { vi: 'Chờ thanh toán', en: 'Awaiting payment' },
    title: {
      vi: 'Chưa ghi nhận thanh toán cho giữ chỗ này',
      en: 'No payment recorded for this hold yet',
    },
    body: {
      vi: 'Lịch sân chỉ được xác nhận sau khi hệ thống đối chiếu thành công thanh toán và điều kiện xác minh liên hệ.',
      en: 'Your booking is confirmed only after payment verification and required contact verification complete.',
    },
    transient: true,
  },
  PAYMENT_UNKNOWN: {
    tone: 'warning',
    badge: { vi: 'Đang xác minh thanh toán', en: 'Verifying payment' },
    title: {
      vi: 'Đang kiểm tra trạng thái giao dịch',
      en: 'Checking payment status',
    },
    body: {
      vi: 'Hệ thống đang đối chiếu lại trạng thái từ cổng thanh toán. Vui lòng KHÔNG thanh toán lại để tránh chuyển tiền trùng.',
      en: 'We are rechecking status with the payment gateway. Please DO NOT pay again to avoid a duplicate charge.',
    },
    doNotRepay: true,
    transient: true,
  },
  CANCEL_REQUESTED: {
    tone: 'warning',
    badge: { vi: 'Đang hủy liên kết thanh toán', en: 'Cancellation in progress' },
    title: {
      vi: 'Đã gửi yêu cầu hủy thanh toán, đang chờ xác nhận',
      en: 'Payment cancellation requested; awaiting confirmation',
    },
    body: {
      vi: 'Yêu cầu hủy liên kết đang được đối chiếu với cổng thanh toán nên chưa xác nhận đã hủy và chưa có kết luận về kết quả thu tiền. Vui lòng KHÔNG thanh toán lại trong lúc chờ cập nhật; nếu tiền đã chuyển trước khi hủy, hệ thống sẽ ghi nhận để Kế toán đối soát và xử lý theo quy trình hoàn tiền.',
      en: 'Your payment-link cancellation is being confirmed with the gateway; it is not cancelled yet and the payment outcome is not final. Please DO NOT pay again while confirmation is pending; if a transfer settled before cancellation, it will be recorded for Finance reconciliation and evidenced refund handling.',
    },
    doNotRepay: true,
    transient: true,
  },
  CANCELLED_UNPAID: {
    tone: 'neutral',
    badge: { vi: 'Liên kết thanh toán đã hủy (chưa thu tiền)', en: 'Payment link cancelled (unpaid)' },
    title: {
      vi: 'Liên kết thanh toán đã hủy và chưa ghi nhận khoản tiền nào',
      en: 'Payment link cancelled with no payment collected',
    },
    body: {
      vi: 'Cổng thanh toán đã xác nhận hủy liên kết này với số tiền đã thu 0 VND; việc hủy liên kết này không tự động hủy lượt giữ chỗ của bạn. Vui lòng không chuyển tiền theo mã QR đã hủy; nếu có giao dịch chuyển trễ, khoản tiền sẽ được đưa vào quy trình Kế toán đối soát và hoàn tiền kèm chứng từ.',
      en: 'The gateway confirmed this payment link was cancelled with 0 VND collected; this alone does not cancel your held reservation. Do not transfer using the cancelled QR code; any late transfer will enter Finance reconciliation and evidenced manual refund handling.',
    },
  },
  PAID_FINALIZING: {
    tone: 'info',
    badge: { vi: 'Đã nhận tiền · Đang chốt sân', en: 'Payment received · Finalizing' },
    title: {
      vi: 'Đã ghi nhận tiền, đang hoàn tất xác nhận sân',
      en: 'Payment received; finalizing your booking',
    },
    body: {
      vi: 'Khoản thanh toán của bạn đã được ghi nhận, nhưng lịch sân chưa hoàn tất xác nhận. Vui lòng chờ cập nhật và không thanh toán lại.',
      en: 'Your payment has been recorded, but the booking is not confirmed yet. Please wait for confirmation and do not pay again.',
    },
    doNotRepay: true,
    transient: true,
  },
  BOOKING_CONFIRMED: {
    tone: 'success',
    badge: { vi: 'Đặt sân đã xác nhận', en: 'Booking confirmed' },
    title: {
      vi: 'Lịch sân đã được xác nhận',
      en: 'Your booking is confirmed',
    },
    body: {
      vi: 'Xác nhận đặt sân đã được ghi nhận trên hệ thống. Số tiền đã thu được hiển thị riêng bên dưới; phần còn lại (nếu có) thanh toán theo điều kiện đơn đặt sân.',
      en: 'Your booking confirmation is recorded. Any amount collected online is shown separately below; any remaining balance follows your booking terms.',
    },
  },
  REFUND_PENDING: {
    tone: 'warning',
    badge: { vi: 'Đang chờ Kế toán hoàn tiền', en: 'Refund queued for Finance' },
    title: {
      vi: 'Đã ghi nhận nghĩa vụ hoàn tiền',
      en: 'Refund obligation recorded',
    },
    body: {
      vi: 'Khoản hoàn tiền đang chờ bộ phận Kế toán kiểm tra và thực hiện chuyển khoản thủ công kèm chứng từ. Hệ thống không tự động hoàn tiền qua cổng thanh toán; vui lòng không thanh toán lại cho đơn này.',
      en: 'Your refund is queued for Finance review and manual bank transfer with reference evidence. Refunds are not settled automatically by the gateway; please do not pay again for this booking.',
    },
    doNotRepay: true,
  },
  REFUNDED: {
    tone: 'neutral',
    badge: { vi: 'Đã ghi nhận hoàn tiền', en: 'Refund recorded' },
    title: {
      vi: 'Bộ phận Kế toán đã ghi nhận hoàn tiền',
      en: 'Finance has recorded your refund',
    },
    body: {
      vi: 'Khoản hoàn tiền đã được cập nhật theo chứng từ đối soát. Bạn có thể tạo một đơn đặt sân mới nếu muốn chọn khung giờ khác.',
      en: 'Your refund settlement has been recorded with Finance evidence. You can create a new reservation if you want to book another slot.',
    },
  },
  MANUAL_REVIEW: {
    tone: 'danger',
    badge: { vi: 'Cần Kế toán rà soát', en: 'Manual Finance review' },
    title: {
      vi: 'Giao dịch đang được Kế toán kiểm tra thủ công',
      en: 'Transaction is under manual Finance review',
    },
    body: {
      vi: 'Trạng thái giao dịch cần xác minh thủ công trước khi hoàn tất phân bổ hoặc hoàn tiền kèm chứng từ. Vui lòng giữ mã tham chiếu bên dưới và KHÔNG thanh toán lại.',
      en: 'This transaction requires manual verification before allocation or evidenced refund handling. Please keep the reference ID below and DO NOT pay again.',
    },
    doNotRepay: true,
  },
  EXPIRED_UNPAID: {
    tone: 'neutral',
    badge: { vi: 'Liên kết thanh toán đã hết hạn (chưa thu tiền)', en: 'Payment link expired (unpaid)' },
    title: {
      vi: 'Liên kết thanh toán này đã hết hạn và chưa ghi nhận tiền',
      en: 'This payment link expired with no payment recorded',
    },
    body: {
      vi: 'Liên kết thanh toán này đã hết hiệu lực với 0 VND đã thu; việc hết hạn chỉ áp dụng cho liên kết này và không tự động làm hết hạn hay hủy đơn đặt sân. Vui lòng không chuyển tiền theo mã QR cũ.',
      en: 'This payment link expired with 0 VND collected; expiry applies only to this payment link and does not by itself expire or cancel the reservation. Please do not transfer funds using the expired QR code.',
    },
  },
};

const BALANCE_CONFIRMED_FINALIZING_COPY: StateCopy = {
  tone: 'info',
  badge: { vi: 'Đã nhận tiền · Đang phân bổ phần còn lại', en: 'Payment received · Allocating balance' },
  title: {
    vi: 'Đã ghi nhận thanh toán phần còn lại, đang hoàn tất phân bổ',
    en: 'Balance payment received; allocation still processing',
  },
  body: {
    vi: 'Khoản thanh toán này đã được ghi nhận và hệ thống đang hoàn tất phân bổ phần còn lại cho đơn đặt sân. Vui lòng chờ cập nhật và KHÔNG thanh toán lại; trạng thái tất toán chỉ cập nhật sau khi phân bổ hoàn tất.',
    en: 'This payment has been recorded and remaining-balance allocation is still processing. Please wait for the update and DO NOT pay again; final settlement status updates only after allocation completes.',
  },
  doNotRepay: true,
  transient: true,
};

const UNKNOWN_STATE_COPY: StateCopy = {
  tone: 'warning',
  badge: { vi: 'Đang đồng bộ trạng thái', en: 'Syncing status' },
  title: {
    vi: 'Trạng thái thanh toán đang được cập nhật',
    en: 'Payment status is updating',
  },
  body: {
    vi: 'Vui lòng làm mới để kiểm tra trạng thái mới nhất từ máy chủ và KHÔNG thanh toán lại cho đến khi có xác nhận rõ ràng.',
    en: 'Please refresh to check the latest server status and DO NOT pay again until status is confirmed.',
  },
  doNotRepay: true,
  transient: true,
};

const TONE_STYLES: Record<Tone, { card: string; badge: string; icon: string }> = {
  neutral: {
    card: 'border-neutral-200 bg-slate-50/80 text-[#0F172A]',
    badge: 'border-neutral-200 bg-white text-neutral-700',
    icon: 'text-neutral-600',
  },
  info: {
    card: 'border-sky-200 bg-sky-50/70 text-sky-950',
    badge: 'border-sky-200 bg-white text-sky-800',
    icon: 'text-sky-700',
  },
  warning: {
    card: 'border-amber-200 bg-amber-50/80 text-amber-950',
    badge: 'border-amber-200 bg-white text-amber-900',
    icon: 'text-amber-700',
  },
  success: {
    card: 'border-emerald-200 bg-[#F4F8F4] text-[#0F172A]',
    badge: 'border-emerald-200 bg-white text-[#16422C]',
    icon: 'text-[#16422C]',
  },
  danger: {
    card: 'border-rose-200 bg-rose-50/80 text-rose-950',
    badge: 'border-rose-200 bg-white text-rose-800',
    icon: 'text-rose-700',
  },
};

function formatTimestamp(iso: string | null, lang: 'vi' | 'en'): string | null {
  if (!iso) return null;
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return null;
  return new Intl.DateTimeFormat(lang === 'en' ? 'en-US' : 'vi-VN', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(parsed);
}

function renderStateIcon(state: string, tone: Tone, iconClass: string) {
  if (state === 'LINK_CREATING' || state === 'PAID_FINALIZING') {
    return <Loader2 className={`h-4 w-4 shrink-0 animate-spin ${iconClass}`} aria-hidden="true" />;
  }
  if (state === 'BOOKING_CONFIRMED') {
    return <CheckCircle2 className={`h-4 w-4 shrink-0 ${iconClass}`} aria-hidden="true" />;
  }
  if (state === 'MANUAL_REVIEW' || tone === 'danger') {
    return <ShieldAlert className={`h-4 w-4 shrink-0 ${iconClass}`} aria-hidden="true" />;
  }
  if (state === 'PAYMENT_UNKNOWN' || state === 'REFUND_PENDING' || tone === 'warning') {
    return <AlertTriangle className={`h-4 w-4 shrink-0 ${iconClass}`} aria-hidden="true" />;
  }
  if (state === 'REFUNDED') {
    return <Wallet className={`h-4 w-4 shrink-0 ${iconClass}`} aria-hidden="true" />;
  }
  return <Clock className={`h-4 w-4 shrink-0 ${iconClass}`} aria-hidden="true" />;
}

export const PaymentSagaNotice: React.FC<PaymentSagaNoticeProps> = ({
  status,
  lang,
  onRefresh,
  refreshing = false,
  className = '',
}) => {
  if (!status) return null;

  const isEn = lang === 'en';
  const copy = status.purpose === 'BALANCE' && status.confirmedAt && status.state === 'PAID_FINALIZING'
    ? BALANCE_CONFIRMED_FINALIZING_COPY : isKnownPaymentSagaState(status.state)
    ? STATE_COPY[status.state]
    : UNKNOWN_STATE_COPY;
  const toneStyle = TONE_STYLES[copy.tone];

  const paidAtText = formatTimestamp(status.paidAt, lang);
  const confirmedAtText = formatTimestamp(status.confirmedAt, lang);
  const nextCheckAtText = copy.transient ? formatTimestamp(status.nextCheckAt, lang) : null;

  const hasMoneyReceived = status.receivedAmount > 0 || Boolean(paidAtText);
  const showRefundRow =
    status.state === 'REFUND_PENDING' ||
    status.state === 'REFUNDED' ||
    status.refundDue > 0 ||
    status.refundedAmount > 0;
  const isHistoricalConfirmation = Boolean(
    confirmedAtText && status.state !== 'BOOKING_CONFIRMED'
  );

  // Neutral generic note only: never render raw `status.reason` text to users.
  const hasAdditionalReasonNote = Boolean(status.reason && status.reason.trim()) &&
    (status.state === 'MANUAL_REVIEW' ||
      status.state === 'PAYMENT_UNKNOWN' ||
      status.state === 'REFUND_PENDING' ||
      status.state === 'EXPIRED_UNPAID');

  return (
    <section
      role="status"
      aria-live="polite"
      aria-atomic="true"
      className={`rounded-2xl border p-4 shadow-2xs space-y-3 ${toneStyle.card} ${className}`.trim()}
    >
      <div className="flex flex-wrap items-start justify-between gap-2.5">
        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${toneStyle.badge}`}
            >
              {renderStateIcon(status.state, copy.tone, toneStyle.icon)}
              <span>{isEn ? copy.badge.en : copy.badge.vi}</span>
            </span>
            <span className="max-w-full truncate font-mono text-[11px] opacity-75" title={status.id}>
              #{status.id.slice(0, 8)}
            </span>
          </div>
          <h4 className="text-sm font-bold leading-snug">
            {isEn ? copy.title.en : copy.title.vi}
          </h4>
        </div>

        {onRefresh && (
          <button
            type="button"
            disabled={refreshing}
            aria-busy={refreshing}
            onClick={onRefresh}
            className="inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-xl border border-black/10 bg-white/90 px-3 py-1.5 text-xs font-semibold text-[#0F172A] hover:bg-white disabled:opacity-55 cursor-pointer"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
            <span>
              {refreshing
                ? isEn
                  ? 'Checking…'
                  : 'Đang kiểm tra…'
                : isEn
                  ? 'Refresh status'
                  : 'Cập nhật trạng thái'}
            </span>
          </button>
        )}
      </div>

      <p className="text-xs leading-relaxed opacity-90">
        {isEn ? copy.body.en : copy.body.vi}
      </p>

      {/* Explicitly separated facts: money received vs booking confirmation vs refund */}
      <dl className="grid grid-cols-1 gap-2 rounded-xl border border-black/10 bg-white/80 p-3 text-xs text-[#0F172A] sm:grid-cols-3">
        <div className="min-w-0 space-y-0.5">
          <dt className="text-[11px] font-semibold text-neutral-500">
            {isEn ? 'Money received' : 'Tiền đã ghi nhận'}
          </dt>
          <dd className="font-bold tabular-nums">
            {hasMoneyReceived
              ? formatSagaVnd(status.receivedAmount, lang)
              : isEn
                ? 'Not recorded yet'
                : 'Chưa ghi nhận'}
          </dd>
          {paidAtText && (
            <dd className="text-[11px] tabular-nums text-neutral-500">
              {isEn ? `Paid at ${paidAtText}` : `Ghi nhận lúc ${paidAtText}`}
            </dd>
          )}
          {status.allocatedAmount > 0 && status.allocatedAmount !== status.receivedAmount && (
            <dd className="text-[11px] tabular-nums text-neutral-600">
              {isEn
                ? `Allocated: ${formatSagaVnd(status.allocatedAmount, lang)}`
                : `Đã phân bổ: ${formatSagaVnd(status.allocatedAmount, lang)}`}
            </dd>
          )}
        </div>

        <div className="min-w-0 space-y-0.5">
          <dt className="text-[11px] font-semibold text-neutral-500">
            {isEn ? 'Booking confirmation' : 'Xác nhận đặt sân'}
          </dt>
          <dd className="font-bold">
            {status.state === 'BOOKING_CONFIRMED'
              ? isEn
                ? 'Confirmed'
                : 'Đã xác nhận'
              : isHistoricalConfirmation
                ? isEn
                  ? 'Confirmation recorded'
                  : 'Đã ghi nhận xác nhận'
                : isEn
                  ? 'Not confirmed'
                  : 'Chưa xác nhận'}
          </dd>
          {confirmedAtText && (
            <dd className="text-[11px] tabular-nums text-neutral-500">
              {isHistoricalConfirmation
                ? isEn
                  ? `Confirmed at ${confirmedAtText}`
                  : `Xác nhận lúc ${confirmedAtText}`
                : isEn
                  ? `At ${confirmedAtText}`
                  : `Lúc ${confirmedAtText}`}
            </dd>
          )}
        </div>

        <div className="min-w-0 space-y-0.5">
          <dt className="text-[11px] font-semibold text-neutral-500">
            {isEn ? 'Refund status' : 'Trạng thái hoàn tiền'}
          </dt>
          {showRefundRow ? (
            <>
              <dd className="font-bold tabular-nums">
                {status.refundedAmount > 0
                  ? `${isEn ? 'Refunded' : 'Đã hoàn'}: ${formatSagaVnd(status.refundedAmount, lang)}`
                  : status.refundDue > 0
                    ? `${isEn ? 'Pending' : 'Chờ hoàn'}: ${formatSagaVnd(status.refundDue, lang)}`
                    : isEn
                      ? 'In Finance queue'
                      : 'Đang chờ Kế toán'}
              </dd>
              {status.refundDue > 0 && status.refundedAmount > 0 && (
                <dd className="text-[11px] tabular-nums text-neutral-600">
                  {isEn
                    ? `Remaining due: ${formatSagaVnd(status.refundDue, lang)}`
                    : `Còn chờ hoàn: ${formatSagaVnd(status.refundDue, lang)}`}
                </dd>
              )}
            </>
          ) : (
            <dd className="font-semibold text-neutral-500">
              {isEn ? 'None' : 'Không phát sinh'}
            </dd>
          )}
        </div>
      </dl>

      {(hasAdditionalReasonNote || nextCheckAtText) && (
        <div className="space-y-1 text-[11px] leading-relaxed opacity-85">
          {hasAdditionalReasonNote && (
            <p>
              {isEn
                ? 'Additional verification details were logged for Finance review. Keep your reference ID if you contact support.'
                : 'Hệ thống đã ghi nhận thêm thông tin để Kế toán kiểm tra. Vui lòng lưu mã tham chiếu khi liên hệ hỗ trợ.'}
            </p>
          )}
          {nextCheckAtText && (
            <p className="tabular-nums">
              {isEn
                ? `Next automatic recheck scheduled around ${nextCheckAtText}.`
                : `Lần tự động đối chiếu tiếp theo dự kiến lúc ${nextCheckAtText}.`}
            </p>
          )}
        </div>
      )}
    </section>
  );
};
