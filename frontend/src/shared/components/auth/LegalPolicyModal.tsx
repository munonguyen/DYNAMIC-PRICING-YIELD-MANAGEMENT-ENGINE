import React, { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { FileText, ShieldCheck, X } from 'lucide-react';

export type LegalDocTab = 'terms' | 'privacy';

interface LegalSection {
  heading: string;
  body: string;
}

interface LegalPolicyModalProps {
  open: boolean;
  activeDoc: LegalDocTab;
  onSelectDoc: (doc: LegalDocTab) => void;
  onClose: () => void;
  onAccept: () => void;
}

/** Modal displaying ArenaPulse Terms of Use and Privacy Policy from login/register consent links. */
export const LegalPolicyModal: React.FC<LegalPolicyModalProps> = ({
  open,
  activeDoc,
  onSelectDoc,
  onClose,
  onAccept,
}) => {
  const { t } = useTranslation();

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const rawSections = t(
    activeDoc === 'terms' ? 'auth.legalConsent.termsSections' : 'auth.legalConsent.privacySections',
    { returnObjects: true }
  );
  const sections: LegalSection[] = Array.isArray(rawSections)
    ? rawSections.filter(
        (item): item is LegalSection =>
          Boolean(item && typeof item === 'object' && 'heading' in item && 'body' in item)
      )
    : [];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#061710]/70 px-4 py-6 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="legal-policy-modal-title"
      onClick={onClose}
    >
      <div
        className="flex max-h-[85vh] w-full max-w-lg flex-col overflow-hidden rounded-3xl border border-neutral-200 bg-white text-[#0F172A] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 border-b border-neutral-100 px-6 py-4">
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[#EFF6FF] px-2.5 py-0.5 text-[11px] font-semibold text-[#0284C7]">
              {activeDoc === 'terms' ? (
                <FileText className="h-3 w-3" />
              ) : (
                <ShieldCheck className="h-3 w-3" />
              )}
              {t('auth.legalConsent.modalBadge')}
            </span>
            <h3 id="legal-policy-modal-title" className="mt-1.5 text-lg font-bold text-[#0F172A]">
              {activeDoc === 'terms'
                ? t('auth.legalConsent.termsTitle')
                : t('auth.legalConsent.privacyTitle')}
            </h3>
            <p className="text-[11px] text-neutral-400">{t('auth.legalConsent.updatedAt')}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t('auth.legalConsent.close')}
            className="rounded-full p-1.5 text-neutral-400 transition hover:bg-neutral-100 hover:text-[#0F172A]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex gap-1.5 border-b border-neutral-100 bg-[#F8FAFC] px-6 py-2.5">
          <button
            type="button"
            onClick={() => onSelectDoc('terms')}
            className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
              activeDoc === 'terms'
                ? 'bg-[#0284C7] text-white shadow-xs'
                : 'text-neutral-600 hover:bg-white hover:text-[#0F172A]'
            }`}
          >
            {t('auth.legalConsent.termsLink')}
          </button>
          <button
            type="button"
            onClick={() => onSelectDoc('privacy')}
            className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
              activeDoc === 'privacy'
                ? 'bg-[#0284C7] text-white shadow-xs'
                : 'text-neutral-600 hover:bg-white hover:text-[#0F172A]'
            }`}
          >
            {t('auth.legalConsent.privacyLink')}
          </button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto px-6 py-5 text-xs leading-relaxed text-neutral-600">
          {sections.map((section) => (
            <div key={section.heading} className="space-y-1">
              <h4 className="text-sm font-semibold text-[#0F172A]">{section.heading}</h4>
              <p>{section.body}</p>
            </div>
          ))}
        </div>

        <div className="flex items-center justify-end gap-2.5 border-t border-neutral-100 bg-[#F8FAFC] px-6 py-3.5">
          <button
            type="button"
            onClick={onClose}
            className="rounded-full border border-neutral-200 bg-white px-4 py-2 text-xs font-semibold text-neutral-600 transition hover:bg-neutral-100"
          >
            {t('auth.legalConsent.close')}
          </button>
          <button
            type="button"
            onClick={() => {
              onAccept();
              onClose();
            }}
            className="rounded-full bg-[#0284C7] px-4 py-2 text-xs font-semibold text-white transition hover:bg-[#0369A1]"
          >
            {t('auth.legalConsent.acceptAndClose')}
          </button>
        </div>
      </div>
    </div>
  );
};
