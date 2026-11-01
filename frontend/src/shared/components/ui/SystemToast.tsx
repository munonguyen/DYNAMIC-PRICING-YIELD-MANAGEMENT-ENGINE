import React from 'react';
import { useTranslation } from 'react-i18next';
import { AlertTriangle, CheckCircle2, Info, X, XCircle } from 'lucide-react';

export type SystemNoticeKind = 'success' | 'error' | 'warning' | 'info';

export interface SystemNotice {
  id?: string;
  kind: SystemNoticeKind;
  title?: string;
  message: string;
}

const STYLE_BY_KIND: Record<
  SystemNoticeKind,
  { wrap: string; iconCls: string; titleCls: string; Icon: React.ComponentType<{ className?: string }> }
> = {
  success: {
    wrap: 'border-[#B6DEC5] bg-[#F1FAF4] text-[#14432B]',
    iconCls: 'text-[#16794C]',
    titleCls: 'text-[#14432B]',
    Icon: CheckCircle2,
  },
  error: {
    wrap: 'border-rose-200 bg-rose-50 text-rose-900',
    iconCls: 'text-rose-600',
    titleCls: 'text-rose-900',
    Icon: XCircle,
  },
  warning: {
    wrap: 'border-amber-200 bg-amber-50 text-amber-950',
    iconCls: 'text-amber-600',
    titleCls: 'text-amber-950',
    Icon: AlertTriangle,
  },
  info: {
    wrap: 'border-sky-200 bg-sky-50 text-sky-950',
    iconCls: 'text-sky-600',
    titleCls: 'text-sky-950',
    Icon: Info,
  },
};

export const SystemToast: React.FC<{
  notice: SystemNotice;
  onDismiss: () => void;
}> = ({ notice, onDismiss }) => {
  const { t } = useTranslation();
  const palette = STYLE_BY_KIND[notice.kind];
  const Icon = palette.Icon;

  return (
    <div
      role={notice.kind === 'error' ? 'alert' : 'status'}
      aria-live="polite"
      className={`fixed bottom-20 left-4 right-4 z-[90] flex max-w-md items-start gap-3 rounded-2xl border p-3.5 shadow-[0_18px_45px_rgba(15,23,42,0.16)] backdrop-blur-md sm:bottom-5 sm:left-5 sm:right-auto ${palette.wrap}`}
    >
      <Icon className={`mt-0.5 h-4 w-4 shrink-0 ${palette.iconCls}`} />
      <div className="min-w-0 flex-1 text-xs leading-relaxed">
        {notice.title && (
          <p className={`font-bold ${palette.titleCls}`}>{notice.title}</p>
        )}
        <p className="font-medium">{notice.message}</p>
      </div>
      <button
        type="button"
        onClick={onDismiss}
        aria-label={t('common.dismissNotice')}
        className="grid h-6 w-6 shrink-0 place-items-center rounded-lg opacity-70 transition hover:bg-black/5 hover:opacity-100"
      >
        <X className="h-3.5 w-3.5" />
      </button>
    </div>
  );
};

export interface InlineAlertBannerProps {
  kind: SystemNoticeKind;
  title?: string;
  message: string;
  hint?: string;
  actionLabel?: string;
  onAction?: () => void;
  onDismiss?: () => void;
  className?: string;
}

export const InlineAlertBanner: React.FC<InlineAlertBannerProps> = ({
  kind,
  title,
  message,
  hint,
  actionLabel,
  onAction,
  onDismiss,
  className = '',
}) => {
  const { t } = useTranslation();
  const palette = STYLE_BY_KIND[kind];
  const Icon = palette.Icon;

  return (
    <div
      role={kind === 'error' || kind === 'warning' ? 'alert' : 'status'}
      className={`flex items-start gap-3 rounded-2xl border px-3.5 py-3 text-xs leading-relaxed shadow-2xs ${palette.wrap} ${className}`}
    >
      <div className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-white/70">
        <Icon className={`h-4 w-4 ${palette.iconCls}`} aria-hidden="true" />
      </div>
      <div className="min-w-0 flex-1 space-y-0.5">
        {title && <p className={`font-bold tracking-tight ${palette.titleCls}`}>{title}</p>}
        <p className="font-medium leading-snug">{message}</p>
        {hint && <p className="text-[11px] opacity-80 leading-snug pt-0.5">{hint}</p>}
        {actionLabel && onAction && (
          <button
            type="button"
            onClick={onAction}
            className="mt-1.5 inline-flex items-center font-semibold underline underline-offset-2 hover:opacity-80"
          >
            {actionLabel}
          </button>
        )}
      </div>
      {onDismiss && (
        <button
          type="button"
          onClick={onDismiss}
          aria-label={t('common.dismissNotice')}
          className="grid h-6 w-6 shrink-0 place-items-center rounded-lg opacity-65 transition hover:bg-black/5 hover:opacity-100"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      )}
    </div>
  );
};

