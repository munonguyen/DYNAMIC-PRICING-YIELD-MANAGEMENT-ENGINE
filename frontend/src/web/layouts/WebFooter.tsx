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
    <footer className="border-t border-neutral-200/80 bg-white pt-9 pb-24 md:pb-9">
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

        <div className="flex flex-wrap items-center gap-5 text-xs font-medium text-neutral-500">
          {PAGE_NAV_ITEMS.filter(
            (p) =>
              p.id !== 'pricing' ||
              Boolean(session && (activeRole === 'MANAGER' || activeRole === 'ADMIN'))
          ).map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => onNavigate(p.id)}
              className={`hover:text-[#0F172A] ${
                currentPage === p.id ? 'font-semibold text-[#16422C]' : ''
              }`}
            >
              {t(`nav.${p.id}`, { defaultValue: p.label })}
            </button>
          ))}
          <a href="/install.html" className="hover:text-[#0F172A]">Cài ArenaPulse</a>
          <a href="/privacy-policy.html" className="hover:text-[#0F172A]">Quyền riêng tư</a>
        </div>
      </ScrollReveal>
    </footer>
  );
};

