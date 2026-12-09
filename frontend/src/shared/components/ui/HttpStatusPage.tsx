import React from 'react';
import { useTranslation } from 'react-i18next';
import {
  ArrowLeft,
  Compass,
  FileQuestion,
  RefreshCw,
  ServerCrash,
  ShieldAlert,
} from 'lucide-react';

export type HttpStatusPageCode = 403 | 404 | 503;

interface HttpStatusPageProps {
  status: HttpStatusPageCode;
  onBackHome: () => void;
  onBrowseCourts?: () => void;
  onRetry?: () => void;
  onSignIn?: () => void;
}

/** Dedicated full-page ArenaPulse UI for essential HTTP states (404, 403, 503). */
export const HttpStatusPage: React.FC<HttpStatusPageProps> = ({
  status,
  onBackHome,
  onBrowseCourts,
  onRetry,
  onSignIn,
}) => {
  const { t } = useTranslation();

  const Icon =
    status === 404
      ? FileQuestion
      : status === 403
        ? ShieldAlert
        : ServerCrash;

  const tone =
    status === 404
      ? {
          badge: 'border-[#DCE8DE] bg-[#F2F7F3] text-[#16422C]',
          iconWrap: 'bg-[#E7F7D4] text-[#16422C]',
          numColor: 'text-[#16422C]/14',
        }
      : status === 403
        ? {
            badge: 'border-amber-200 bg-amber-50 text-amber-900',
            iconWrap: 'bg-amber-100 text-amber-700',
            numColor: 'text-amber-500/15',
          }
        : {
            badge: 'border-rose-200 bg-rose-50 text-rose-900',
            iconWrap: 'bg-rose-100 text-rose-600',
            numColor: 'text-rose-500/15',
          };

  return (
    <main className="mx-auto flex min-h-[72vh] w-full max-w-[760px] items-center justify-center px-4 pb-24 pt-24 sm:px-6 sm:pt-28">
      <section
        aria-labelledby="http-status-heading"
        className="relative w-full overflow-hidden rounded-[28px] border border-[#DCE8DE] bg-white px-5 py-8 text-center shadow-[0_20px_54px_rgba(15,23,42,0.06)] sm:px-10 sm:py-12"
      >
        <div
          aria-hidden="true"
          className={`pointer-events-none select-none text-[84px] font-black leading-none tracking-tighter tabular-nums sm:text-[116px] ${tone.numColor}`}
        >
          {status}
        </div>

        <div className="-mt-6 flex flex-col items-center sm:-mt-8">
          <div
            className={`flex h-14 w-14 items-center justify-center rounded-2xl shadow-xs ${tone.iconWrap}`}
          >
            <Icon className="h-7 w-7" aria-hidden="true" />
          </div>

          <span
            className={`mt-4 inline-flex items-center rounded-full border px-3 py-1 text-[11px] font-bold ${tone.badge}`}
          >
            {t(`notices.statusPages.${status}.badge`)}
          </span>

          <h1
            id="http-status-heading"
            className="mt-3 text-balance text-xl font-bold tracking-tight text-[#0F172A] sm:text-2xl"
          >
            {t(`notices.statusPages.${status}.title`)}
          </h1>

          <p className="mt-2 max-w-md text-xs leading-relaxed text-neutral-600 sm:text-sm">
            {t(`notices.statusPages.${status}.message`)}
          </p>

          <div className="mt-5 w-full max-w-md rounded-2xl border border-neutral-200/80 bg-[#F8FAF8] px-4 py-3 text-xs leading-relaxed text-neutral-600">
            {t(`notices.statusPages.${status}.hint`)}
          </div>

          <div className="mt-6 flex w-full flex-col items-center justify-center gap-2.5 sm:w-auto sm:flex-row">
            {status === 503 && onRetry && (
              <button
                type="button"
                onClick={onRetry}
                className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-full bg-[#16422C] px-6 py-2.5 text-xs font-bold text-[#E7F7D4] transition hover:bg-[#0F2E1F] sm:w-auto"
              >
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{t('notices.alertActions.retry')}</span>
              </button>
            )}

            {status === 403 && onSignIn && (
              <button
                type="button"
                onClick={onSignIn}
                className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-full bg-[#16422C] px-6 py-2.5 text-xs font-bold text-[#E7F7D4] transition hover:bg-[#0F2E1F] sm:w-auto"
              >
                <span>{t('notices.alertActions.relogin')}</span>
              </button>
            )}

            <button
              type="button"
              onClick={onBackHome}
              className={`inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-full px-6 py-2.5 text-xs font-bold transition sm:w-auto ${
                status === 404
                  ? 'bg-[#16422C] text-[#E7F7D4] hover:bg-[#0F2E1F]'
                  : 'border border-neutral-200 bg-white text-[#0F172A] hover:bg-neutral-50'
              }`}
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{t('notices.alertActions.backHome')}</span>
            </button>

            {onBrowseCourts && (
              <button
                type="button"
                onClick={onBrowseCourts}
                className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-full border border-neutral-200 bg-white px-5 py-2.5 text-xs font-semibold text-[#16422C] transition hover:border-[#16422C]/40 hover:bg-[#F4F8F4] sm:w-auto"
              >
                <Compass className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{t('notices.alertActions.browseCourts')}</span>
              </button>
            )}
          </div>
        </div>
      </section>
    </main>
  );
};
