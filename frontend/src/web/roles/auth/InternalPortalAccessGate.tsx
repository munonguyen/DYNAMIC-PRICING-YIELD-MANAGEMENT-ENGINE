import React from 'react';
import { useTranslation } from 'react-i18next';
import { ScrollReveal } from '@shared/components/ui/motionPrimitives';
import { ActionButton } from '@shared/components/ui/FairwayControls';
import { RoleSystemFrame } from '@web/layouts/RoleSystemFrame';

interface InternalPortalAccessGateProps {
  onOpenInternalLogin?: () => void;
}

/**
 * Unauthenticated entry screen shown when visiting /governance without an active session.
 */
export const InternalPortalAccessGate: React.FC<InternalPortalAccessGateProps> = ({
  onOpenInternalLogin,
}) => {
  const { t } = useTranslation();

  const steps = [
    {
      title: t('userExtra.roleCenter.step1Title'),
      desc: t('userExtra.roleCenter.step1Desc'),
    },
    {
      title: t('userExtra.roleCenter.step2Title'),
      desc: t('userExtra.roleCenter.step2Desc'),
    },
    {
      title: t('userExtra.roleCenter.step3Title'),
      desc: t('userExtra.roleCenter.step3Desc'),
    },
  ];

  return (
    <RoleSystemFrame system="auth" className="bg-[#F7F9F8] pt-14 sm:pt-16">
      <section id="command-center" className="py-16 sm:py-24">
        <div className="mx-auto max-w-[960px] px-4 sm:px-8">
          <ScrollReveal className="rounded-[30px] border border-neutral-200/90 bg-white p-7 sm:p-11 shadow-[0_24px_60px_rgba(15,23,42,0.06)] space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold uppercase tracking-[0.12em] text-[#16422C]">
                {t('userExtra.roleCenter.portalEyebrow')}
              </span>
              <span className="rounded-full bg-[#F4F8F4] border border-[#16422C]/20 px-3 py-1 text-[11px] font-semibold text-[#16422C]">
                {t('userExtra.roleCenter.sessionBadge')}
              </span>
            </div>

            <div>
              <h2 className="text-2xl sm:text-[34px] font-semibold tracking-[-0.025em] leading-[1.15] text-[#0F172A]">
                {t('userExtra.roleCenter.heroTitle')}
              </h2>
              <p className="mt-3 text-sm leading-relaxed text-neutral-600">
                {t('userExtra.roleCenter.heroDescBefore')}
                <strong>{t('userExtra.roleCenter.heroDescRole')}</strong>
                {t('userExtra.roleCenter.heroDescAfter')}
              </p>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 text-xs">
              {steps.map((stepCard) => (
                <div
                  key={stepCard.title}
                  className="rounded-2xl border border-neutral-200/75 bg-[#F8FAFC] p-4"
                >
                  <div className="font-semibold text-[#0F172A]">{stepCard.title}</div>
                  <p className="mt-1 text-[11px] leading-relaxed text-neutral-500">
                    {stepCard.desc}
                  </p>
                </div>
              ))}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-4 border-t border-neutral-100 pt-5">
              <span className="text-xs text-neutral-500">
                {t('userExtra.roleCenter.footerNote')}
              </span>
              <ActionButton
                variant="forest"
                size="lg"
                arrow="right"
                onClick={() => onOpenInternalLogin?.()}
              >
                {t('userExtra.roleCenter.loginCta')}
              </ActionButton>
            </div>
          </ScrollReveal>
        </div>
      </section>
    </RoleSystemFrame>
  );
};
