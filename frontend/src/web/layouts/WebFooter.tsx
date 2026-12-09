import React from 'react';
import { useTranslation } from 'react-i18next';
import type { AppPageId, AuthSession, RoleCode } from '@shared/types/marketplace';
import { ArenaPulseLogo } from '@shared/components/ui/ArenaPulseLogo';
import { ScrollReveal } from '@shared/components/ui/motionPrimitives';
import { PAGE_NAV_ITEMS } from './FairwayHeader';

interface WebFooterProps {
  currentPage: AppPageId;
  session: AuthSession | null;
  activeRole: RoleCode;
  onNavigate: (page: AppPageId) => void;
}

export const WebFooter: React.FC<WebFooterProps> = ({
  currentPage,
  session,
  activeRole,
  onNavigate,
}) => {
  const { t } = useTranslation();
  if (currentPage === 'login') return null;

  return (
    <footer className="border-t border-neutral-200/80 bg-white pt-8 pb-[calc(var(--mobile-nav-height)+env(safe-area-inset-bottom)+5rem)] md:py-9">
      <ScrollReveal
        yOffset={14}
        className="mx-auto flex max-w-[1400px] flex-col items-start justify-between gap-4 px-4 sm:px-8 md:flex-row md:items-center md:pr-24"
      >
        <button
          type="button"
          onClick={() => onNavigate('home')}
          className="flex flex-wrap items-center gap-3 text-left text-[#0F172A] rounded-lg focus:outline-none"
        >
          <ArenaPulseLogo variant="dark" size="sm" />
          <span className="text-xs text-neutral-400">
            {t('footer.tagline')}
          </span>
        </button>

        <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-xs font-medium text-neutral-500">
          {PAGE_NAV_ITEMS.filter(
            (p) =>
              p.id !== 'pricing' ||
              Boolean(session && (activeRole === 'MANAGER' || activeRole === 'ADMIN'))
          ).map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => onNavigate(p.id)}
              className={`inline-flex min-h-11 items-center hover:text-[#0F172A] ${
                currentPage === p.id ? 'font-semibold text-[#16422C]' : ''
              }`}
            >
              {t(`nav.${p.id}`, { defaultValue: p.label })}
            </button>
          ))}
          <a
            href="/terms"
            onClick={(e) => {
              e.preventDefault();
              onNavigate('terms');
            }}
            className={`inline-flex min-h-11 items-center hover:text-[#0F172A] ${
              currentPage === 'terms' ? 'font-semibold text-[#16422C]' : ''
            }`}
          >
            {t('auth.legalConsent.termsLink')}
          </a>
          <a
            href="/privacy"
            onClick={(e) => {
              e.preventDefault();
              onNavigate('privacy');
            }}
            className={`inline-flex min-h-11 items-center hover:text-[#0F172A] ${
              currentPage === 'privacy' ? 'font-semibold text-[#16422C]' : ''
            }`}
          >
            {t('auth.legalConsent.privacyLink')}
          </a>
        </div>
      </ScrollReveal>
      <div className="mx-auto mt-4 flex max-w-[1400px] flex-wrap items-center justify-between gap-2 break-words border-t border-neutral-100 px-4 pt-4 text-xs text-neutral-500 sm:px-8 md:pr-24">
        <span>
          © 2026 ArenaPulse (arenapulse.online) · {t('footer.responsibleOwner')}: <strong className="font-medium text-[#0F172A]">Nguyen The Nam</strong>
        </span>
        <span className="min-w-0 [overflow-wrap:anywhere]">
          Email: <a href="mailto:munonguyen2005@gmail.com" className="hover:text-[#0284C7]">munonguyen2005@gmail.com</a> · {t('footer.phoneLabel')}: <a href="tel:0373457169" className="hover:text-[#0284C7]">0373457169</a>
        </span>
      </div>
    </footer>
  );
};

