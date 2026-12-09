import { useEffect, useState } from 'react';
import { useReducedMotion } from 'framer-motion';

export type PlayerTierKey = 'legend' | 'pro' | 'rising' | 'challenger';

export interface PlayerTierInfo {
  key: PlayerTierKey;
  minCheckIns: number;
  badgeClass: string;
  dotClass: string;
  accentHex: string;
}

export const PLAYER_TIERS: readonly PlayerTierInfo[] = [
  {
    key: 'legend',
    minCheckIns: 30,
    badgeClass: 'border-[#FCD34D] bg-gradient-to-r from-[#FEF3C7] to-[#FDE68A]/70 text-[#92400E]',
    dotClass: 'bg-[#F59E0B]',
    accentHex: '#F59E0B',
  },
  {
    key: 'pro',
    minCheckIns: 15,
    badgeClass: 'border-[#A7F3D0] bg-gradient-to-r from-[#ECFDF5] to-[#D1FAE5]/80 text-[#065F46]',
    dotClass: 'bg-[#10B981]',
    accentHex: '#10B981',
  },
  {
    key: 'rising',
    minCheckIns: 5,
    badgeClass: 'border-[#BAE6FD] bg-gradient-to-r from-[#F0F9FF] to-[#E0F2FE]/80 text-[#075985]',
    dotClass: 'bg-[#0284C7]',
    accentHex: '#0284C7',
  },
  {
    key: 'challenger',
    minCheckIns: 1,
    badgeClass: 'border-[#D1DFD4] bg-[#F4F8F5] text-[#355645]',
    dotClass: 'bg-[#16422C]',
    accentHex: '#16422C',
  },
] as const;

export function getPlayerTier(checkIns: number): PlayerTierInfo {
  for (const tier of PLAYER_TIERS) {
    if (checkIns >= tier.minCheckIns) return tier;
  }
  return PLAYER_TIERS[PLAYER_TIERS.length - 1];
}

const VENUE_SHOWCASE_COVERS = [
  '/images/rankings/venue-indoor-court.jpg',
  '/images/rankings/venue-outdoor-court.jpg',
  '/images/court-badminton-arena.jpg',
  '/images/court-pickleball-indoor.jpg',
  '/images/court-tennis-pro.jpg',
  '/images/sport-complex-aerial.jpg',
] as const;

function hashSeed(seed: string): number {
  let hash = 0;
  for (let i = 0; i < seed.length; i += 1) {
    hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  }
  return hash;
}

export function getVenueShowcaseImage(seed: string, preferredUrl?: string | null): string {
  if (preferredUrl && preferredUrl.trim().length > 0) return preferredUrl.trim();
  return VENUE_SHOWCASE_COVERS[hashSeed(seed) % VENUE_SHOWCASE_COVERS.length];
}

interface AthletePersona {
  bgFrom: string;
  bgTo: string;
  jersey: string;
  jerseyAccent: string;
  skin: string;
  hair: string;
  band: string;
  sport: 'paddle' | 'shuttle' | 'ball' | 'star' | 'visor' | 'cap';
}

const ATHLETE_PERSONAS: readonly AthletePersona[] = [
  {
    bgFrom: '#FEF3C7',
    bgTo: '#FDE68A',
    jersey: '#16422C',
    jerseyAccent: '#A2F9A0',
    skin: '#F6C7A3',
    hair: '#1E293B',
    band: '#F59E0B',
    sport: 'visor',
  },
  {
    bgFrom: '#DCFCE7',
    bgTo: '#BBF7D0',
    jersey: '#0F4C81',
    jerseyAccent: '#BAE6FD',
    skin: '#F3C19C',
    hair: '#3F2718',
    band: '#16A34A',
    sport: 'paddle',
  },
  {
    bgFrom: '#E0F2FE',
    bgTo: '#BAE6FD',
    jersey: '#7C2D12',
    jerseyAccent: '#FED7AA',
    skin: '#F7CEAE',
    hair: '#0F172A',
    band: '#0284C7',
    sport: 'shuttle',
  },
  {
    bgFrom: '#FCE7F3',
    bgTo: '#FBCFE8',
    jersey: '#1E3A5F',
    jerseyAccent: '#FDE68A',
    skin: '#F4C6A4',
    hair: '#292524',
    band: '#DB2777',
    sport: 'cap',
  },
  {
    bgFrom: '#EDE9FE',
    bgTo: '#DDD6FE',
    jersey: '#14532D',
    jerseyAccent: '#FEF08A',
    skin: '#F0BC96',
    hair: '#1F2937',
    band: '#7C3AED',
    sport: 'ball',
  },
  {
    bgFrom: '#FFEDD5',
    bgTo: '#FED7AA',
    jersey: '#0E4F7E',
    jerseyAccent: '#A7F3D0',
    skin: '#F5C9A7',
    hair: '#334155',
    band: '#EA580C',
    sport: 'star',
  },
] as const;

interface AthleteAvatarProps {
  seed: string;
  sizeClass: string;
  avatarUrl?: string | null;
  alt?: string;
}

/** Deterministic illustrated sports athlete avatar with optional real photo override. */
export function AthleteAvatar({ seed, sizeClass, avatarUrl, alt = '' }: AthleteAvatarProps) {
  const [imgFailed, setImgFailed] = useState(false);

  if (avatarUrl && !imgFailed) {
    return (
      <img
        src={avatarUrl}
        alt={alt}
        loading="lazy"
        onError={() => setImgFailed(true)}
        className={`${sizeClass} rounded-full object-cover`}
      />
    );
  }

  const idx = hashSeed(seed) % ATHLETE_PERSONAS.length;
  const p = ATHLETE_PERSONAS[idx];
  const gradId = `ap-av-${idx}-${hashSeed(seed) % 997}`;

  return (
    <svg
      viewBox="0 0 80 80"
      aria-hidden={alt ? undefined : true}
      role={alt ? 'img' : undefined}
      aria-label={alt || undefined}
      className={`${sizeClass} overflow-hidden rounded-full`}
    >
      <defs>
        <linearGradient id={gradId} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor={p.bgFrom} />
          <stop offset="100%" stopColor={p.bgTo} />
        </linearGradient>
      </defs>
      <rect width="80" height="80" fill={`url(#${gradId})`} />
      {/* Subtle Stadium Arc Accent */}
      <circle cx="64" cy="16" r="22" fill="white" fillOpacity="0.32" />
      <circle cx="14" cy="68" r="16" fill="white" fillOpacity="0.22" />

      {/* Shoulders & Athletic Jersey */}
      <path d="M14 80 C16 61 27 54 40 54 C53 54 64 61 66 80 Z" fill={p.jersey} />
      <path d="M31 55 L40 65 L49 55" fill="none" stroke={p.jerseyAccent} strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M23 66 L26 80 M57 66 L54 80" stroke={p.jerseyAccent} strokeWidth="2" strokeOpacity="0.45" />

      {/* Neck */}
      <rect x="35" y="45" width="10" height="12" rx="4" fill={p.skin} />

      {/* Head */}
      <circle cx="40" cy="34" r="14.5" fill={p.skin} />
      {/* Ears */}
      <circle cx="25.5" cy="35" r="2.8" fill={p.skin} />
      <circle cx="54.5" cy="35" r="2.8" fill={p.skin} />

      {/* Hair / Cap / Visor */}
      {p.sport === 'cap' ? (
        <>
          <path d="M25 30 C25 19 32 15 40 15 C48 15 55 19 55 30 Z" fill={p.band} />
          <path d="M23 29 Q42 25 60 31 Q44 33 23 29 Z" fill={p.jersey} />
        </>
      ) : (
        <>
          <path d="M25.5 31 C25.5 19 32 15 40 15 C48 15 54.5 19 54.5 31 C51 25 46 23 40 23 C34 23 29 25 25.5 31 Z" fill={p.hair} />
          {/* Athletic Headband / Visor */}
          <rect x="25.5" y="24.5" width="29" height="4.5" rx="2.2" fill={p.band} />
          {p.sport === 'visor' && (
            <path d="M25 28.5 Q40 32.5 55 28.5 L57 30.8 Q40 35 23 30.8 Z" fill={p.jersey} fillOpacity="0.9" />
          )}
        </>
      )}

      {/* Expressive Minimal Eyes & Confident Smile */}
      <circle cx="34.5" cy="35.5" r="1.7" fill="#1E293B" />
      <circle cx="45.5" cy="35.5" r="1.7" fill="#1E293B" />
      <path d="M35.5 41.2 Q40 44.6 44.5 41.2" fill="none" stroke="#9A3412" strokeWidth="1.8" strokeLinecap="round" />

      {/* Mini Sport Accessory Corner Accent */}
      {p.sport === 'paddle' && (
        <g transform="translate(56 48) rotate(24)">
          <rect x="0" y="0" width="9" height="11" rx="4" fill="#F59E0B" stroke="#FFFFFF" strokeWidth="1.2" />
          <rect x="3.5" y="11" width="2.2" height="6" rx="1" fill="#1E293B" />
        </g>
      )}
      {p.sport === 'shuttle' && (
        <g transform="translate(56 50) rotate(20)">
          <path d="M5 0 L10 10 L0 10 Z" fill="#FFFFFF" stroke="#0284C7" strokeWidth="1.1" />
          <circle cx="5" cy="11" r="2.6" fill="#F59E0B" />
        </g>
      )}
      {p.sport === 'ball' && (
        <g transform="translate(57 54)">
          <circle cx="5" cy="5" r="5" fill="#BEF264" stroke="#16422C" strokeWidth="1.2" />
          <path d="M2 2 Q5 5 2 8 M8 2 Q5 5 8 8" fill="none" stroke="#FFFFFF" strokeWidth="1" />
        </g>
      )}
    </svg>
  );
}

/** Translucent illustrated challenger silhouette for unclaimed podium slots (#2 / #3). */
export function ChallengerSilhouetteAvatar({ rank }: { rank: 2 | 3 }) {
  const accent = rank === 2 ? '#64748B' : '#D97706';
  const bg = rank === 2 ? '#F1F5F9' : '#FFF7ED';
  return (
    <svg viewBox="0 0 80 80" aria-hidden="true" className="h-14 w-14 overflow-hidden rounded-full sm:h-16 sm:w-16">
      <rect width="80" height="80" fill={bg} />
      <circle cx="40" cy="31" r="12" fill={accent} fillOpacity="0.22" />
      <path d="M18 76 C20 58 29 51 40 51 C51 51 60 58 62 76 Z" fill={accent} fillOpacity="0.18" />
      <circle cx="40" cy="31" r="12" fill="none" stroke={accent} strokeOpacity="0.45" strokeWidth="1.6" strokeDasharray="4 3" />
    </svg>
  );
}

/** Smooth count-up integer/decimal counter respecting prefers-reduced-motion. */
export function AnimatedStatNumber({
  value,
  formatter,
}: {
  value: number;
  formatter: Intl.NumberFormat;
}) {
  const prefersReduced = useReducedMotion();
  const [display, setDisplay] = useState(value);

  useEffect(() => {
    if (prefersReduced || !Number.isFinite(value)) {
      setDisplay(value);
      return;
    }
    const start = 0;
    const duration = 680;
    const startTime = performance.now();
    let rafId = 0;

    const step = (now: number) => {
      const elapsed = now - startTime;
      const progress = Math.min(1, elapsed / duration);
      // Ease-out cubic
      const eased = 1 - Math.pow(1 - progress, 3);
      const current = start + (value - start) * eased;
      setDisplay(Number.isInteger(value) ? Math.round(current) : Math.round(current * 10) / 10);
      if (progress < 1) {
        rafId = requestAnimationFrame(step);
      } else {
        setDisplay(value);
      }
    };

    rafId = requestAnimationFrame(step);
    return () => cancelAnimationFrame(rafId);
  }, [prefersReduced, value]);

  return <>{formatter.format(display)}</>;
}
