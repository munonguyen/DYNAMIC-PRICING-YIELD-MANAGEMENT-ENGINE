import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  AlertTriangle,
  CheckCircle2,
  Info,
  RefreshCw,
  ShieldAlert,
  WifiOff,
  X,
  XCircle,
} from 'lucide-react';
import { getHttpStatusLabel } from '@shared/utils/systemMessages';

export type SystemNoticeKind = 'success' | 'error' | 'warning' | 'info';

export interface SystemNotice {
  id?: string;
  kind: SystemNoticeKind;
  title?: string;
  message: string;
  hint?: string;
  httpStatus?: number;
  errorCode?: string;
  actionLabel?: string;
  onAction?: () => void;
  secondaryLabel?: string;
  onSecondaryAction?: () => void;
  durationMs?: number;
}

interface NoticePalette {
  accentBar: string;
  border: string;
  iconBg: string;
  iconCls: string;
  titleCls: string;
  badgeCls: string;
  actionCls: string;
  inlineWrap: string;
  Icon: React.ComponentType<{ className?: string }>;
}

const STYLE_BY_KIND: Record<SystemNoticeKind, NoticePalette> = {
  success: {
    accentBar: 'bg-[#16794C]',
    border: 'border-[#B6DEC5]',
    iconBg: 'bg-[#E7F7D4]',
    iconCls: 'text-[#16422C]',
    titleCls: 'text-[#14432B]',
    badgeCls: 'bg-[#E7F7D4] text-[#16422C] border-[#B6DEC5]',
    actionCls: 'bg-[#16422C] text-[#E7F7D4] hover:bg-[#0F2E1F]',
    inlineWrap: 'border-[#B6DEC5] bg-[#F1FAF4] text-[#14432B]',
    Icon: CheckCircle2,
  },
  error: {
    accentBar: 'bg-rose-600',
    border: 'border-rose-200/95',
    iconBg: 'bg-rose-100',
    iconCls: 'text-rose-600',
    titleCls: 'text-rose-950',
    badgeCls: 'bg-rose-50 text-rose-700 border-rose-200',
    actionCls: 'bg-rose-600 text-white hover:bg-rose-700',
    inlineWrap: 'border-rose-200 bg-rose-50/90 text-rose-950',
    Icon: XCircle,
  },
  warning: {
    accentBar: 'bg-amber-500',
    border: 'border-amber-200/95',
    iconBg: 'bg-amber-100',
    iconCls: 'text-amber-700',
    titleCls: 'text-amber-950',
    badgeCls: 'bg-amber-50 text-amber-800 border-amber-200',
    actionCls: 'bg-amber-900 text-white hover:bg-amber-950',
    inlineWrap: 'border-amber-200 bg-amber-50/90 text-amber-950',
    Icon: AlertTriangle,
  },
  info: {
    accentBar: 'bg-[#0E4F7E]',
    border: 'border-sky-200/95',
    iconBg: 'bg-sky-100',
    iconCls: 'text-[#0E4F7E]',
    titleCls: 'text-[#0C4A6E]',
    badgeCls: 'bg-sky-50 text-[#0E4F7E] border-sky-200',
    actionCls: 'bg-[#0E4F7E] text-white hover:bg-[#093A5E]',
    inlineWrap: 'border-sky-200 bg-sky-50/90 text-[#0C4A6E]',
    Icon: Info,
  },
};

function formatHttpPill(httpStatus?: number): string | null {
  if (httpStatus === undefined || httpStatus === null) return null;
  if (httpStatus === 0) return 'OFFLINE';
  return `HTTP ${httpStatus}`;
}

/** Floating system HTTP alert toast positioned cleanly below top bar on mobile & desktop. */
export const SystemToast: React.FC<{
  notice: SystemNotice;
  onDismiss: () => void;
}> = ({ notice, onDismiss }) => {
  const { t } = useTranslation();
  const [paused, setPaused] = useState(false);
  const palette = STYLE_BY_KIND[notice.kind];
  const StatusIcon =
    notice.httpStatus === 0
      ? WifiOff
      : notice.httpStatus === 403 || notice.httpStatus === 401
        ? ShieldAlert
        : palette.Icon;

  const httpPill = formatHttpPill(notice.httpStatus);
  const httpCategory = getHttpStatusLabel(notice.httpStatus);

  const autoDismissMs =
    notice.durationMs !== undefined
      ? notice.durationMs
      : notice.kind === 'error' || notice.onAction
        ? 0
        : notice.kind === 'warning'
          ? 9000
          : 5500;

  useEffect(() => {
    if (!autoDismissMs || paused) return;
    const timer = window.setTimeout(onDismiss, autoDismissMs);
    return () => window.clearTimeout(timer);
  }, [autoDismissMs, notice.id, onDismiss, paused]);

  return (
    <div
      role={notice.kind === 'error' || notice.kind === 'warning' ? 'alert' : 'status'}
      aria-live={notice.kind === 'error' ? 'assertive' : 'polite'}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      className={`fixed top-[4.45rem] inset-x-3 z-[90] overflow-hidden rounded-2xl border bg-white/98 text-[#0F172A] shadow-[0_22px_54px_rgba(15,23,42,0.18)] backdrop-blur-xl sm:top-20 sm:right-5 sm:left-auto sm:w-[410px] ${palette.border}`}
    >
      <div className="flex">
        <div className={`w-1.5 shrink-0 ${palette.accentBar}`} aria-hidden="true" />
        <div className="min-w-0 flex-1 p-3.5 sm:p-4">
          <div className="flex items-start gap-3">
            <div
              className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl ${palette.iconBg}`}
            >
              <StatusIcon className={`h-4 w-4 ${palette.iconCls}`} aria-hidden="true" />
            </div>

            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-1.5">
                {notice.title && (
                  <p className={`text-[13px] font-bold leading-snug ${palette.titleCls}`}>
                    {notice.title}
                  </p>
                )}
                {httpPill && (
                  <span
                    className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-extrabold tabular-nums tracking-wide ${palette.badgeCls}`}
                  >
                    {httpPill}
                  </span>
                )}
                {httpCategory && (
                  <span className="text-[10.5px] font-semibold text-neutral-500">
                    {httpCategory}
                  </span>
                )}
              </div>

              <p className="mt-1 text-xs font-medium leading-relaxed text-[#1E293B]">
                {notice.message}
              </p>

              {notice.hint && (
                <p className="mt-1 text-[11px] leading-snug text-neutral-500">{notice.hint}</p>
              )}

              {notice.errorCode && (
                <p className="mt-1.5 inline-block rounded-md bg-neutral-100 px-1.5 py-0.5 font-mono text-[10px] font-medium text-neutral-600">
                  {notice.errorCode}
                </p>
              )}

              {(notice.actionLabel || notice.secondaryLabel) && (
                <div className="mt-2.5 flex flex-wrap items-center gap-2">
                  {notice.actionLabel && notice.onAction && (
                    <button
                      type="button"
                      onClick={() => {
                        notice.onAction?.();
                        onDismiss();
                      }}
                      className={`inline-flex min-h-8 items-center gap-1 rounded-full px-3 py-1 text-[11.5px] font-bold transition ${palette.actionCls}`}
                    >
                      <span>{notice.actionLabel}</span>
                    </button>
                  )}
                  {notice.secondaryLabel && notice.onSecondaryAction && (
                    <button
                      type="button"
                      onClick={() => {
                        notice.onSecondaryAction?.();
                        onDismiss();
                      }}
                      className="inline-flex min-h-8 items-center rounded-full border border-neutral-200 bg-white px-3 py-1 text-[11.5px] font-semibold text-neutral-700 transition hover:bg-neutral-50"
                    >
                      {notice.secondaryLabel}
                    </button>
                  )}
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={onDismiss}
              aria-label={t('common.dismissNotice')}
              className="grid h-7 w-7 shrink-0 place-items-center rounded-lg text-neutral-400 transition hover:bg-neutral-100 hover:text-neutral-700"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

export interface ConnectivityBannerState {
  kind: 'offline' | 'degraded' | 'rate_limit' | 'restored';
  httpStatus?: number;
  title: string;
  message: string;
  retryAfterSeconds?: number;
}

/** Persistent top system banner for offline state, 502/503/504 gateway outages, and 429 cooldowns. */
export const SystemConnectivityBanner: React.FC<{
  state: ConnectivityBannerState | null;
  onRetry?: () => void;
  onDismiss?: () => void;
}> = ({ state, onRetry, onDismiss }) => {
  const { t } = useTranslation();
  if (!state) return null;

  const isRestored = state.kind === 'restored';
  const isRateLimit = state.kind === 'rate_limit';

  const wrapCls = isRestored
    ? 'border-[#B6DEC5] bg-[#F1FAF4]/95 text-[#14432B]'
    : isRateLimit
      ? 'border-amber-200 bg-amber-50/96 text-amber-950'
      : 'border-rose-200 bg-rose-50/96 text-rose-950';

  const badgeCls = isRestored
    ? 'bg-[#16422C] text-[#E7F7D4]'
    : isRateLimit
      ? 'bg-amber-600 text-white'
      : 'bg-rose-600 text-white';

  const statusTag = isRestored
    ? 'HTTP 200'
    : state.httpStatus && state.httpStatus > 0
      ? `HTTP ${state.httpStatus}`
      : 'OFFLINE';

  return (
    <div
      role={isRestored ? 'status' : 'alert'}
      aria-live="polite"
      className="pointer-events-none fixed inset-x-3 top-[4.35rem] z-[80] mx-auto max-w-[920px] sm:top-[4.75rem]"
    >
      <div
        className={`pointer-events-auto flex flex-wrap items-center justify-between gap-2.5 rounded-2xl border px-3.5 py-2.5 text-xs shadow-[0_12px_32px_rgba(15,23,42,0.12)] backdrop-blur-md sm:px-4 ${wrapCls}`}
      >
        <div className="flex min-w-0 flex-1 items-center gap-2.5">
          <span
            className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-extrabold tabular-nums ${badgeCls}`}
          >
            {state.kind === 'offline' ? (
              <WifiOff className="h-3 w-3" aria-hidden="true" />
            ) : isRestored ? (
              <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
            ) : (
              <AlertTriangle className="h-3 w-3" aria-hidden="true" />
            )}
            <span>{statusTag}</span>
          </span>
          <div className="min-w-0 flex-1">
            <span className="font-bold">{state.title}</span>
            <span className="hidden sm:inline"> — {state.message}</span>
            <p className="mt-0.5 text-[11px] opacity-85 sm:hidden">{state.message}</p>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          {!isRestored && onRetry && (
            <button
              type="button"
              onClick={onRetry}
              className="inline-flex min-h-8 items-center gap-1 rounded-full bg-white px-3 py-1 text-[11px] font-bold text-[#0F172A] shadow-2xs ring-1 ring-black/10 transition hover:bg-neutral-50"
            >
              <RefreshCw className="h-3 w-3" aria-hidden="true" />
              <span>{t('notices.alertActions.retry')}</span>
            </button>
          )}
          {onDismiss && (
            <button
              type="button"
              onClick={onDismiss}
              aria-label={t('common.dismissNotice')}
              className="grid h-7 w-7 place-items-center rounded-lg opacity-70 transition hover:bg-black/5 hover:opacity-100"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>
    </div>
  );
};

export interface InlineAlertBannerProps {
  kind: SystemNoticeKind;
  title?: string;
  message: string;
  hint?: string;
  httpStatus?: number;
  errorCode?: string;
  actionLabel?: string;
  onAction?: () => void;
  onDismiss?: () => void;
  className?: string;
}

/** Inline HTTP/validation alert banner used across forms, checkout, and internal portals. */
export const InlineAlertBanner: React.FC<InlineAlertBannerProps> = ({
  kind,
  title,
  message,
  hint,
  httpStatus,
  errorCode,
  actionLabel,
  onAction,
  onDismiss,
  className = '',
}) => {
  const { t } = useTranslation();
  const palette = STYLE_BY_KIND[kind];
  const Icon = palette.Icon;
  const httpPill = formatHttpPill(httpStatus);

  return (
    <div
      role={kind === 'error' || kind === 'warning' ? 'alert' : 'status'}
      className={`relative flex items-start gap-3 overflow-hidden rounded-2xl border px-3.5 py-3 text-xs leading-relaxed shadow-2xs ${palette.inlineWrap} ${className}`}
    >
      <div className={`absolute inset-y-0 left-0 w-1 ${palette.accentBar}`} aria-hidden="true" />
      <div className="mt-0.5 ml-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-white/80">
        <Icon className={`h-4 w-4 ${palette.iconCls}`} aria-hidden="true" />
      </div>
      <div className="min-w-0 flex-1 space-y-0.5">
        {(title || httpPill) && (
          <div className="flex flex-wrap items-center gap-1.5">
            {title && <p className={`font-bold tracking-tight ${palette.titleCls}`}>{title}</p>}
            {httpPill && (
              <span
                className={`inline-flex items-center rounded-full border px-1.5 py-0.5 text-[9.5px] font-extrabold tabular-nums ${palette.badgeCls}`}
              >
                {httpPill}
              </span>
            )}
          </div>
        )}
        <p className="font-medium leading-snug">{message}</p>
        {hint && <p className="pt-0.5 text-[11px] leading-snug opacity-80">{hint}</p>}
        {errorCode && (
          <p className="pt-0.5 font-mono text-[10px] opacity-70">{errorCode}</p>
        )}
        {actionLabel && onAction && (
          <button
            type="button"
            onClick={onAction}
            className="mt-1.5 inline-flex items-center font-bold underline underline-offset-2 hover:opacity-80"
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
