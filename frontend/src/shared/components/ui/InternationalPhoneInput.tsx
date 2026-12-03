/// <reference lib="es2021.intl" />
import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { getCountries, getCountryCallingCode, type CountryCode } from 'libphonenumber-js/max';

interface Props {
  id: string;
  value: string;
  country: CountryCode;
  onChange: (value: string) => void;
  onCountryChange: (country: CountryCode) => void;
  disabled?: boolean;
  invalid?: boolean;
  describedBy?: string;
  onBlur?: () => void;
  surface?: 'muted' | 'white';
}

function CountryFlagBadge({ country }: { country: CountryCode }) {
  switch (country) {
    case 'VN':
      return (
        <svg viewBox="0 0 24 16" aria-hidden="true" className="h-4 w-6 shrink-0 rounded-[3px] shadow-2xs ring-1 ring-black/10">
          <rect width="24" height="16" fill="#DA251D" />
          <polygon points="12,3.1 13.15,6.65 16.88,6.65 13.86,8.84 15.02,12.39 12,10.2 8.98,12.39 10.14,8.84 7.12,6.65 10.85,6.65" fill="#FFCD00" />
        </svg>
      );
    case 'JP':
      return (
        <svg viewBox="0 0 24 16" aria-hidden="true" className="h-4 w-6 shrink-0 rounded-[3px] shadow-2xs ring-1 ring-black/10">
          <rect width="24" height="16" fill="#FFFFFF" />
          <circle cx="12" cy="8" r="4.5" fill="#BC002D" />
        </svg>
      );
    case 'KR':
      return (
        <svg viewBox="0 0 24 16" aria-hidden="true" className="h-4 w-6 shrink-0 rounded-[3px] shadow-2xs ring-1 ring-black/10">
          <rect width="24" height="16" fill="#FFFFFF" />
          <path d="M12 4.2A3.8 3.8 0 0 1 15.8 8a1.9 1.9 0 0 1-3.8 0 1.9 1.9 0 0 0-3.8 0A3.8 3.8 0 0 1 12 4.2Z" fill="#CD2E3A" />
          <path d="M12 11.8A3.8 3.8 0 0 1 8.2 8a1.9 1.9 0 0 1 3.8 0 1.9 1.9 0 0 0 3.8 0A3.8 3.8 0 0 1 12 11.8Z" fill="#0047A0" />
        </svg>
      );
    case 'SG':
      return (
        <svg viewBox="0 0 24 16" aria-hidden="true" className="h-4 w-6 shrink-0 rounded-[3px] shadow-2xs ring-1 ring-black/10">
          <rect width="24" height="8" fill="#EF3340" />
          <rect y="8" width="24" height="8" fill="#FFFFFF" />
          <circle cx="5.8" cy="4" r="2.4" fill="#FFFFFF" />
          <circle cx="6.7" cy="4" r="2.1" fill="#EF3340" />
        </svg>
      );
    case 'TH':
      return (
        <svg viewBox="0 0 24 16" aria-hidden="true" className="h-4 w-6 shrink-0 rounded-[3px] shadow-2xs ring-1 ring-black/10">
          <rect width="24" height="16" fill="#A51931" />
          <rect y="2.6" width="24" height="10.8" fill="#F4F5F8" />
          <rect y="5.2" width="24" height="5.6" fill="#2D2A4A" />
        </svg>
      );
    case 'US':
      return (
        <svg viewBox="0 0 24 16" aria-hidden="true" className="h-4 w-6 shrink-0 rounded-[3px] shadow-2xs ring-1 ring-black/10">
          <rect width="24" height="16" fill="#B22234" />
          <path d="M0 2.3h24M0 5.3h24M0 8.3h24M0 11.3h24M0 14.3h24" stroke="#FFFFFF" strokeWidth="1.2" />
          <rect width="10.5" height="8.6" fill="#3C3B6E" />
        </svg>
      );
    case 'GB':
      return (
        <svg viewBox="0 0 24 16" aria-hidden="true" className="h-4 w-6 shrink-0 rounded-[3px] shadow-2xs ring-1 ring-black/10">
          <rect width="24" height="16" fill="#012169" />
          <path d="M0 0l24 16M24 0L0 16" stroke="#FFFFFF" strokeWidth="2.4" />
          <path d="M0 0l24 16M24 0L0 16" stroke="#C8102E" strokeWidth="1.2" />
          <path d="M12 0v16M0 8h24" stroke="#FFFFFF" strokeWidth="4" />
          <path d="M12 0v16M0 8h24" stroke="#C8102E" strokeWidth="2.4" />
        </svg>
      );
    case 'FR':
      return (
        <svg viewBox="0 0 24 16" aria-hidden="true" className="h-4 w-6 shrink-0 rounded-[3px] shadow-2xs ring-1 ring-black/10">
          <rect width="8" height="16" fill="#0055A4" />
          <rect x="8" width="8" height="16" fill="#FFFFFF" />
          <rect x="16" width="8" height="16" fill="#EF4135" />
        </svg>
      );
    case 'DE':
      return (
        <svg viewBox="0 0 24 16" aria-hidden="true" className="h-4 w-6 shrink-0 rounded-[3px] shadow-2xs ring-1 ring-black/10">
          <rect width="24" height="5.33" fill="#111827" />
          <rect y="5.33" width="24" height="5.34" fill="#DD0000" />
          <rect y="10.67" width="24" height="5.33" fill="#FFCE00" />
        </svg>
      );
    case 'CN':
      return (
        <svg viewBox="0 0 24 16" aria-hidden="true" className="h-4 w-6 shrink-0 rounded-[3px] shadow-2xs ring-1 ring-black/10">
          <rect width="24" height="16" fill="#DE2910" />
          <polygon points="5,2.4 5.6,4.2 7.5,4.2 6,5.3 6.5,7.1 5,6 3.5,7.1 4,5.3 2.5,4.2 4.4,4.2" fill="#FFDE00" />
        </svg>
      );
    case 'AU':
      return (
        <svg viewBox="0 0 24 16" aria-hidden="true" className="h-4 w-6 shrink-0 rounded-[3px] shadow-2xs ring-1 ring-black/10">
          <rect width="24" height="16" fill="#00008B" />
          <rect width="10.5" height="8" fill="#012169" />
          <path d="M5.25 0v8M0 4h10.5" stroke="#FFFFFF" strokeWidth="1.8" />
          <path d="M5.25 0v8M0 4h10.5" stroke="#C8102E" strokeWidth="1" />
          <circle cx="17.5" cy="5.5" r="1" fill="#FFFFFF" />
          <circle cx="19.5" cy="9.5" r="1" fill="#FFFFFF" />
          <circle cx="15.5" cy="11.5" r="1" fill="#FFFFFF" />
        </svg>
      );
    default:
      return (
        <span className="inline-flex h-4 min-w-6 items-center justify-center rounded-[3px] border border-neutral-200 bg-white px-1 text-[10px] font-bold tracking-wide text-neutral-600">
          {country}
        </span>
      );
  }
}

export function InternationalPhoneInput({ id, value, country, onChange, onCountryChange, disabled, invalid, describedBy, onBlur, surface = 'muted' }: Props) {
  const { t, i18n } = useTranslation();
  const locale = i18n.resolvedLanguage?.startsWith('en') ? 'en' : 'vi';
  const countries = useMemo(() => {
    const regionNames = new Intl.DisplayNames([locale], { type: 'region' });
    return getCountries()
      .map(c => ({ country: c, name: regionNames.of(c) ?? c, code: getCountryCallingCode(c) }))
      .sort((a, b) => (a.country === 'VN' ? -1 : b.country === 'VN' ? 1 : a.name.localeCompare(b.name, locale)));
  }, [locale]);
  const callingCode = getCountryCallingCode(country);
  const idleSurface = surface === 'white'
    ? 'border-neutral-300/90 bg-white hover:border-neutral-400 focus-within:border-[#16422C] focus-within:bg-white focus-within:ring-3 focus-within:ring-[#16422C]/10'
    : 'border-neutral-200 bg-[#F8F9FA] hover:border-neutral-300 focus-within:border-[#16422C] focus-within:bg-white focus-within:ring-3 focus-within:ring-[#16422C]/10';

  return <div className={`flex min-h-11 min-w-0 items-stretch rounded-xl border transition-[border-color,box-shadow,background-color] ${disabled
    ? 'border-neutral-200 bg-neutral-100 opacity-65'
    : invalid
      ? 'border-rose-400 bg-white focus-within:border-rose-500 focus-within:ring-3 focus-within:ring-rose-100'
      : idleSurface}`}>
    <div className="group/country relative w-[108px] shrink-0">
      <select id={`${id}-country`} aria-label={t('common.phoneCountryAria')} value={country} disabled={disabled}
        onChange={event => onCountryChange(event.target.value as CountryCode)}
        className="peer absolute inset-0 z-10 h-full w-full cursor-pointer appearance-none rounded-l-xl text-base opacity-0 focus:outline-none focus-visible:outline-none disabled:cursor-not-allowed">
        {countries.map(option => <option key={option.country} value={option.country}>
          {option.name} (+{option.code})
        </option>)}
      </select>
      <div aria-hidden="true" className="pointer-events-none flex h-full items-center justify-between gap-1.5 rounded-l-xl px-2.5 transition-colors group-hover/country:bg-neutral-100/75 peer-focus-visible:bg-[#16422C]/5">
        <CountryFlagBadge country={country} />
        <span className="text-[13px] font-semibold tabular-nums text-[#0F172A]">+{callingCode}</span>
        <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.7" className="h-3.5 w-3.5 shrink-0 text-neutral-400">
          <path d="m4 6 4 4 4-4" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </div>
    </div>
    <span aria-hidden="true" className="my-2 w-px shrink-0 bg-neutral-200" />
    <input id={id} name="customerPhone" type="tel" inputMode="tel" autoComplete="tel-national" maxLength={40}
      disabled={disabled} value={value} onChange={event => onChange(event.target.value)} onBlur={onBlur}
      aria-invalid={invalid || undefined} aria-describedby={describedBy}
      placeholder={country === 'VN' ? '0912 345 678' : t('common.phonePlaceholder')}
      className="min-w-0 flex-1 rounded-r-xl border-0 bg-transparent px-3.5 py-2.5 text-base font-medium tabular-nums text-[#0F172A] outline-none placeholder:font-normal placeholder:text-neutral-400 focus:outline-none focus-visible:outline-none disabled:cursor-not-allowed sm:text-sm" />
  </div>;
}
