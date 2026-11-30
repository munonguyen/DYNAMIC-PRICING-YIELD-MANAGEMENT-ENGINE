/// <reference lib="es2021.intl" />
import { getCountries, getCountryCallingCode, type CountryCode } from 'libphonenumber-js/max';

const regionNames = new Intl.DisplayNames(['vi'], { type: 'region' });
const countries = getCountries().map(country => ({ country, name: regionNames.of(country) ?? country,
  code: getCountryCallingCode(country) })).sort((a, b) => a.country === 'VN' ? -1 : b.country === 'VN' ? 1 : a.name.localeCompare(b.name, 'vi'));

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
}

export function InternationalPhoneInput({ id, value, country, onChange, onCountryChange, disabled, invalid, describedBy, onBlur }: Props) {
  const callingCode = getCountryCallingCode(country);

  return <div className={`flex min-h-11 min-w-0 items-stretch rounded-xl border transition-[border-color,box-shadow,background-color] ${disabled
    ? 'border-neutral-200 bg-neutral-100 opacity-65'
    : invalid
      ? 'border-rose-400 bg-white focus-within:border-rose-500 focus-within:ring-3 focus-within:ring-rose-100'
      : 'border-neutral-200 bg-[#F8F9FA] hover:border-neutral-300 focus-within:border-[#16422C] focus-within:bg-white focus-within:ring-3 focus-within:ring-[#16422C]/10'}`}>
    <div className="group/country relative w-28 shrink-0">
      <select id={`${id}-country`} aria-label="Quốc gia của số điện thoại" value={country} disabled={disabled}
        onChange={event => onCountryChange(event.target.value as CountryCode)}
        className="peer absolute inset-0 z-10 h-full w-full cursor-pointer appearance-none rounded-l-xl text-base opacity-0 focus:outline-none focus-visible:outline-none disabled:cursor-not-allowed">
        {countries.map(option => <option key={option.country} value={option.country}>
          {option.name} (+{option.code})
        </option>)}
      </select>
      <div aria-hidden="true" className="pointer-events-none flex h-full items-center justify-between gap-1.5 rounded-l-xl px-3 transition-colors group-hover/country:bg-neutral-100/80 peer-focus-visible:bg-[#16422C]/5">
        <span className="inline-flex h-5 min-w-6 items-center justify-center rounded border border-neutral-200 bg-white px-1 text-[10px] font-semibold tracking-wide text-neutral-500">{country}</span>
        <span className="text-[13px] font-semibold tabular-nums text-[#0F172A]">+{callingCode}</span>
        <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" className="h-3 w-3 shrink-0 text-neutral-400">
          <path d="m4 6 4 4 4-4" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </div>
    </div>
    <span aria-hidden="true" className="my-2.5 w-px shrink-0 bg-neutral-200" />
    <input id={id} name="customerPhone" type="tel" inputMode="tel" autoComplete="tel-national" maxLength={40}
      disabled={disabled} value={value} onChange={event => onChange(event.target.value)} onBlur={onBlur}
      aria-invalid={invalid || undefined} aria-describedby={describedBy}
      placeholder={country === 'VN' ? '0912 345 678' : 'Số điện thoại'}
      className="min-w-0 flex-1 rounded-r-xl border-0 bg-transparent px-3 py-2.5 text-base tabular-nums text-[#0F172A] outline-none placeholder:text-neutral-400 focus:outline-none focus-visible:outline-none disabled:cursor-not-allowed sm:text-sm" />
  </div>;
}
