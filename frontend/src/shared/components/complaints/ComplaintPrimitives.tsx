import { useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Clock3,
  Copy,
  FileCheck2,
  MessageSquare,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import type { ComplaintCase, ComplaintCategory, ComplaintStatus } from '@shared/types/complaints';
import { ApiRequestError, localizeSystemMessage } from '@shared/utils/systemMessages';

export const complaintInput =
  'w-full min-w-0 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm font-medium text-slate-900 outline-none transition focus:border-[#236144] focus:ring-4 focus:ring-emerald-900/5 disabled:opacity-60';
export const complaintPrimary =
  'inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-[#174C36] px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-[#103D2A] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-emerald-800 disabled:cursor-not-allowed disabled:opacity-50';
export const complaintSecondary =
  'inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-800 disabled:opacity-50';

export const QUICK_BANK_CODES = ['VCB', 'TCB', 'MB', 'ACB', 'BIDV', 'VPB', 'TPB'] as const;

export function useComplaintLocale() {
  const { i18n } = useTranslation();
  const vi = i18n.language.toLowerCase().startsWith('vi');
  const locale = vi ? 'vi-VN' : 'en-GB';
  return {
    vi,
    tr: (vietnamese: string, english: string) => (vi ? vietnamese : english),
    money: (amount: number) =>
      new Intl.NumberFormat(locale, {
        style: 'currency',
        currency: 'VND',
        maximumFractionDigits: 0,
      }).format(amount),
    date: (value: string) =>
      new Date(value).toLocaleString(locale, {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      }),
  };
}

const statuses: Record<
  ComplaintStatus,
  { vi: string; en: string; color: string; icon: typeof Clock3 }
> = {
  SUBMITTED: {
    vi: 'Đã tiếp nhận',
    en: 'Submitted',
    color: 'border-sky-200 bg-sky-50 text-sky-800',
    icon: Clock3,
  },
  UNDER_REVIEW: {
    vi: 'Đang xem xét',
    en: 'Under review',
    color: 'border-amber-200 bg-amber-50 text-amber-900',
    icon: ShieldCheck,
  },
  NEEDS_INFORMATION: {
    vi: 'Cần bổ sung',
    en: 'Information needed',
    color: 'border-orange-200 bg-orange-50 text-orange-800',
    icon: MessageSquare,
  },
  REFUND_APPROVED: {
    vi: 'Đã duyệt hoàn',
    en: 'Refund approved',
    color: 'border-emerald-200 bg-emerald-50 text-emerald-800',
    icon: FileCheck2,
  },
  REFUNDED: {
    vi: 'Đã hoàn tiền',
    en: 'Refund recorded',
    color: 'border-emerald-200 bg-emerald-50 text-emerald-800',
    icon: CheckCircle2,
  },
  REJECTED: {
    vi: 'Không chấp thuận',
    en: 'Declined',
    color: 'border-rose-200 bg-rose-50 text-rose-800',
    icon: XCircle,
  },
  RESOLVED: {
    vi: 'Đã giải quyết',
    en: 'Resolved',
    color: 'border-slate-200 bg-slate-100 text-slate-700',
    icon: CheckCircle2,
  },
};

export function ComplaintStatusBadge({ status }: { status: ComplaintStatus }) {
  const { vi } = useComplaintLocale();
  const config = statuses[status];
  const Icon = config.icon;
  return (
    <span
      className={`inline-flex max-w-full items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold ${config.color}`}
    >
      <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      {vi ? config.vi : config.en}
    </span>
  );
}

export const complaintCategories: ComplaintCategory[] = [
  'VENUE_UNAVAILABLE',
  'SERVICE_QUALITY',
  'PAYMENT',
  'REFUND_DELAY',
  'OTHER',
];
export function categoryLabel(category: ComplaintCategory, vi: boolean) {
  const labels = {
    VENUE_UNAVAILABLE: ['Sân không thể sử dụng', 'Venue unavailable'],
    SERVICE_QUALITY: ['Chất lượng dịch vụ', 'Service quality'],
    PAYMENT: ['Thanh toán & biên nhận', 'Payment & receipt'],
    REFUND_DELAY: ['Tiến độ hoàn tiền', 'Refund delay'],
    OTHER: ['Vấn đề khác', 'Other issue'],
  };
  return labels[category][vi ? 0 : 1];
}

export function CopyIdButton({ value, label }: { value: string; label?: string }) {
  const { tr } = useComplaintLocale();
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Ignore clipboard denials in restricted frames
    }
  };

  return (
    <button
      type="button"
      onClick={() => void handleCopy()}
      title={value}
      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 font-mono text-[10px] font-semibold text-slate-600 transition hover:border-[#174C36]/40 hover:text-[#174C36]"
    >
      {copied ? (
        <Check className="h-3 w-3 text-emerald-600" aria-hidden="true" />
      ) : (
        <Copy className="h-3 w-3 text-slate-400" aria-hidden="true" />
      )}
      <span>{copied ? tr('Đã chép', 'Copied') : label || value}</span>
    </button>
  );
}

export function ComplaintNotice({
  children,
  success = false,
}: {
  children: ReactNode;
  success?: boolean;
}) {
  const Icon = success ? CheckCircle2 : AlertCircle;
  return (
    <div
      role={success ? 'status' : 'alert'}
      className={`relative flex items-start gap-2.5 overflow-hidden rounded-xl border py-3 pl-4 pr-3 text-xs leading-relaxed sm:text-sm ${
        success
          ? 'border-emerald-200 bg-emerald-50/90 text-emerald-950'
          : 'border-rose-200 bg-rose-50/90 text-rose-900'
      }`}
    >
      <span
        aria-hidden="true"
        className={`absolute inset-y-0 left-0 w-1 ${success ? 'bg-[#174C36]' : 'bg-rose-600'}`}
      />
      <Icon className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
      <span className="min-w-0 break-words font-medium">{children}</span>
    </div>
  );
}

export function ComplaintAmounts({ complaint }: { complaint: ComplaintCase }) {
  const { tr, money } = useComplaintLocale();
  const approved = Math.max(0, complaint.approvedAmount);
  const refunded = Math.max(0, complaint.refundedAmount);
  const remaining = Math.max(0, approved - refunded);
  const pct = approved > 0 ? Math.min(100, Math.round((refunded / approved) * 100)) : 0;

  return (
    <div className="space-y-2.5">
      <div className="grid grid-cols-1 gap-px overflow-hidden rounded-2xl border border-slate-200 bg-slate-200 min-[450px]:grid-cols-3">
        {[
          [tr('Khách đề nghị', 'Requested'), complaint.requestedAmount],
          [tr('Tổng được duyệt', 'Approved total'), complaint.approvedAmount],
          [tr('Đã ghi nhận hoàn', 'Refund recorded'), complaint.refundedAmount],
        ].map(([label, value], i) => (
          <div
            key={String(label)}
            className={`min-w-0 p-3.5 ${i === 2 ? 'bg-[#EDF5EF]' : 'bg-white'}`}
          >
            <p className="text-[11px] font-medium text-slate-500">{label}</p>
            <p
              className={`mt-1 break-words text-base font-bold tabular-nums tracking-tight sm:text-lg ${
                i === 2 ? 'text-[#174C36]' : 'text-slate-900'
              }`}
            >
              {money(Number(value))}
            </p>
          </div>
        ))}
      </div>
      {approved > 0 && (
        <div className="rounded-xl border border-slate-200/80 bg-[#F8FAF7] px-3.5 py-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
            <span className="font-semibold text-slate-600">
              {tr('Tiến độ đối soát hoàn tiền', 'Refund reconciliation progress')} ({pct}%)
            </span>
            <span className="font-bold tabular-nums text-[#174C36]">
              {remaining > 0
                ? tr(`Còn lại: ${money(remaining)}`, `Remaining: ${money(remaining)}`)
                : tr('Đã hoàn đủ 100%', '100% recorded')}
            </span>
          </div>
          <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-200">
            <div
              className="h-full rounded-full bg-[#174C36] transition-all duration-300"
              style={{ width: `${pct}%` }}
            />
          </div>
        </div>
      )}
    </div>
  );
}

export function ComplaintProgress({ status }: { status: ComplaintStatus }) {
  const { tr } = useComplaintLocale();
  const isRejected = status === 'REJECTED';
  const step =
    status === 'SUBMITTED'
      ? 0
      : ['UNDER_REVIEW', 'NEEDS_INFORMATION'].includes(status)
        ? 1
        : status === 'REFUND_APPROVED'
          ? 2
          : 3;
  const labels = [
    tr('Tiếp nhận', 'Received'),
    tr('Kiểm tra', 'Review'),
    tr('Quyết định', 'Decision'),
    isRejected ? tr('Từ chối', 'Declined') : tr('Hoàn tất', 'Complete'),
  ];
  return (
    <ol aria-label={tr('Tiến trình hồ sơ', 'Case progress')} className="grid grid-cols-4 gap-1.5">
      {labels.map((label, i) => {
        const active = i <= step;
        const barColor = !active
          ? 'bg-slate-200'
          : isRejected && i === 3
            ? 'bg-rose-600'
            : 'bg-[#246044]';
        const textColor = !active
          ? 'text-slate-400'
          : isRejected && i === 3
            ? 'text-rose-700'
            : 'text-[#174C36]';
        return (
          <li key={label} aria-current={i === step ? 'step' : undefined} className="min-w-0">
            <div className={`h-1.5 rounded-full transition-colors ${barColor}`} />
            <p className={`mt-2 truncate text-[10px] font-semibold sm:text-xs ${textColor}`}>
              {label}
            </p>
          </li>
        );
      })}
    </ol>
  );
}

export function complaintError(cause: unknown) {
  if (cause instanceof ApiRequestError) {
    return localizeSystemMessage(cause.message, cause.status, cause.code);
  }
  return cause instanceof Error ? localizeSystemMessage(cause.message) : String(cause);
}
export const complaintIsOpen = (status: ComplaintStatus) =>
  ['SUBMITTED', 'UNDER_REVIEW', 'NEEDS_INFORMATION'].includes(status);
