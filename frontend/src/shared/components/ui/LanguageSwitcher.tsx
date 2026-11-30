import React from 'react';
import { useTranslation } from 'react-i18next';
import { getCurrentLanguage, setAppLanguage, type AppLanguage } from '@shared/i18n';

interface LanguageSwitcherProps {
  variant?: 'light' | 'dark';
  className?: string;
}

export const LanguageSwitcher: React.FC<LanguageSwitcherProps> = ({
  variant = 'light',
  className = '',
}) => {
  const { t, i18n } = useTranslation();
  const active: AppLanguage = (i18n.resolvedLanguage || getCurrentLanguage()).startsWith('en')
    ? 'en'
    : 'vi';

  const isDark = variant === 'dark';

  const displayClass = /\bhidden\b/.test(className) ? '' : 'inline-flex';

  return (
    <div
      role="group"
      aria-label={t('common.languageLabel')}
      className={`${displayClass} items-center rounded-full border p-0.5 text-[11px] font-semibold ${
        isDark
          ? 'border-white/25 bg-white/10 text-white backdrop-blur-md'
          : 'border-neutral-200 bg-neutral-100/90 text-neutral-700'
      } ${className}`}
    >
      {(['vi', 'en'] as const).map((lang) => {
        const selected = active === lang;
        return (
          <button
            key={lang}
            type="button"
            onClick={() => void setAppLanguage(lang)}
            aria-pressed={selected}
            className={`rounded-full px-2 py-1 uppercase tracking-wide transition ${
              selected
                ? isDark
                  ? 'bg-white text-[#0F172A] shadow-xs'
                  : 'bg-[#16422C] text-white shadow-xs'
                : isDark
                  ? 'text-white/75 hover:text-white'
                  : 'text-neutral-500 hover:text-neutral-900'
            }`}
          >
            {lang}
          </button>
        );
      })}
    </div>
  );
};

