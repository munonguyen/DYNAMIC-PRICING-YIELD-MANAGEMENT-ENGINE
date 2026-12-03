import React from 'react';

interface ArenaPulseLogoProps {
  variant?: 'dark' | 'light';
  size?: 'sm' | 'md' | 'lg';
  showTagline?: boolean;
  showDomain?: boolean;
  className?: string;
}

const sizes = {
  sm: { icon: 28, text: 'text-[17px]' },
  md: { icon: 34, text: 'text-[20px]' },
  lg: { icon: 44, text: 'text-[26px]' },
};

/** ArenaPulse's approved architectural A and court-line signature. */
export const ArenaPulseLogo: React.FC<ArenaPulseLogoProps> = ({
  variant = 'dark',
  size = 'md',
  showTagline = false,
  showDomain = false,
  className = '',
}) => {
  const isLight = variant === 'light';
  const dimensions = sizes[size];

  return (
    <span role="img" aria-label="ArenaPulse" className={`flex w-fit shrink-0 items-center gap-2 select-none ${className}`}>
      <svg
        width={dimensions.icon}
        height={dimensions.icon}
        viewBox="48 48 416 416"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="shrink-0"
        aria-hidden="true"
        focusable="false"
      >
        <path
          d="M72 436L240 76H312L440 436H344L313 348H201L164 436H72ZM226 284H291L264 196L226 284Z"
          fill={isLight ? '#FFFFFF' : '#16422C'}
          fillRule="evenodd"
          clipRule="evenodd"
        />
        <path d="M219 302H284L320 274H400L412 306H331L295 334H204L219 302Z" fill="#B8F36B" />
      </svg>
      <span aria-hidden="true" className="flex flex-col leading-none">
        <span className="inline-flex items-baseline gap-0.5 whitespace-nowrap">
          <span className={`${dimensions.text} font-bold tracking-[-0.035em] ${isLight ? 'text-white' : 'text-[#16422C]'}`}>
            ArenaPulse
          </span>
          {showDomain && (
            <span className={`hidden text-[10px] font-medium sm:inline ${isLight ? 'text-white/70' : 'text-[#64748B]'}`}>
              .online
            </span>
          )}
        </span>
        {showTagline && (
          <span className={`mt-1 text-[9px] font-semibold uppercase tracking-[0.14em] ${isLight ? 'text-white/70' : 'text-[#64748B]'}`}>
            Sports Yield Platform
          </span>
        )}
      </span>
    </span>
  );
};
