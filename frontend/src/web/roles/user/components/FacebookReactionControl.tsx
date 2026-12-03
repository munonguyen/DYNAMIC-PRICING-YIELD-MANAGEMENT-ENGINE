import React, { useEffect, useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { ThumbsUp } from 'lucide-react';
import type { CommunityPostItem, CommunityReactionType } from '@shared/types/marketplace';
import i18n from '@shared/i18n';
import { EXPO_EASE } from '@shared/components/ui/motionPrimitives';

export interface ReactionMeta {
  type: CommunityReactionType;
  label: string;
  textClass: string;
  activeBgClass: string;
  badgeBgClass: string;
}

export const FACEBOOK_REACTIONS: readonly ReactionMeta[] = [
  {
    type: 'LIKE',
    get label() { return i18n.t('userExtra.reactions.LIKE'); },
    textClass: 'text-[#1877F2]',
    activeBgClass: 'bg-sky-50 text-[#1877F2]',
    badgeBgClass: 'bg-[#1877F2]',
  },
  {
    type: 'LOVE',
    get label() { return i18n.t('userExtra.reactions.LOVE'); },
    textClass: 'text-[#F33E58]',
    activeBgClass: 'bg-rose-50 text-[#F33E58]',
    badgeBgClass: 'bg-[#F33E58]',
  },
  {
    type: 'FIRE',
    get label() { return i18n.t('userExtra.reactions.FIRE'); },
    textClass: 'text-orange-600',
    activeBgClass: 'bg-orange-50 text-orange-700',
    badgeBgClass: 'bg-gradient-to-br from-amber-500 to-orange-600',
  },
  {
    type: 'HAHA',
    get label() { return i18n.t('userExtra.reactions.HAHA'); },
    textClass: 'text-amber-600',
    activeBgClass: 'bg-amber-50 text-amber-700',
    badgeBgClass: 'bg-[#F7B125]',
  },
  {
    type: 'WOW',
    get label() { return i18n.t('userExtra.reactions.WOW'); },
    textClass: 'text-amber-600',
    activeBgClass: 'bg-amber-50 text-amber-700',
    badgeBgClass: 'bg-[#F7B125]',
  },
  {
    type: 'SAD',
    get label() { return i18n.t('userExtra.reactions.SAD'); },
    textClass: 'text-amber-600',
    activeBgClass: 'bg-amber-50 text-amber-700',
    badgeBgClass: 'bg-[#F7B125]',
  },
  {
    type: 'ANGRY',
    get label() { return i18n.t('userExtra.reactions.ANGRY'); },
    textClass: 'text-[#E9710F]',
    activeBgClass: 'bg-orange-50 text-[#D9480F]',
    badgeBgClass: 'bg-gradient-to-b from-[#F56038] to-[#F7B125]',
  },
];

export const REACTION_META_MAP: Record<CommunityReactionType, ReactionMeta> = FACEBOOK_REACTIONS.reduce(
  (acc, item) => {
    acc[item.type] = item;
    return acc;
  },
  {} as Record<CommunityReactionType, ReactionMeta>
);

export const ReactionSvgIcon: React.FC<{
  type: CommunityReactionType;
  size?: number;
}> = ({ type, size = 34 }) => {
  const gradId = useId();
  switch (type) {
    case 'LIKE':
      return (
        <svg viewBox="0 0 40 40" width={size} height={size} className="drop-shadow-xs">
          <defs>
            <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#3B9BFF" />
              <stop offset="100%" stopColor="#1464D6" />
            </linearGradient>
          </defs>
          <circle cx="20" cy="20" r="20" fill={`url(#${gradId})`} />
          <path
            d="M13 18.5h-2.5c-.8 0-1.5.7-1.5 1.5v8c0 .8.7 1.5 1.5 1.5H13v-11zm2 11h7.6c1.1 0 2.1-.7 2.4-1.8l2-6.2c.4-1.2-.5-2.5-1.8-2.5h-5.3l.7-4.1c.2-1-.4-2-1.4-2.3-.8-.2-1.7.2-2.1 1l-3.1 6.4v9.5z"
            fill="#FFFFFF"
          />
        </svg>
      );
    case 'LOVE':
      return (
        <svg viewBox="0 0 40 40" width={size} height={size} className="drop-shadow-xs">
          <defs>
            <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#FF5B73" />
              <stop offset="100%" stopColor="#D61F3E" />
            </linearGradient>
          </defs>
          <circle cx="20" cy="20" r="20" fill={`url(#${gradId})`} />
          <path
            d="M20 30.2s-8.8-5.5-10.3-11.3c-.9-3.4 1.3-6.7 4.7-7.1 2.2-.3 4.3.7 5.6 2.4 1.3-1.7 3.4-2.7 5.6-2.4 3.4.4 5.6 3.7 4.7 7.1C28.8 24.7 20 30.2 20 30.2z"
            fill="#FFFFFF"
          />
        </svg>
      );
    case 'FIRE':
      return (
        <svg viewBox="0 0 40 40" width={size} height={size} className="drop-shadow-xs">
          <defs>
            <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#FFB020" />
              <stop offset="100%" stopColor="#EA580C" />
            </linearGradient>
          </defs>
          <circle cx="20" cy="20" r="20" fill={`url(#${gradId})`} />
          <path
            d="M21.4 9.5c.3 3.1-1.9 5.3-1.9 5.3s2.9.6 4.4 3.1c.6-1.4.4-2.8.4-2.8 2.8 1.9 4.5 4.8 4.5 8 0 4.8-3.9 8.7-8.8 8.7s-8.8-3.9-8.8-8.7c0-4.9 4-9.2 10.2-13.6zm-1.4 12.1c-1.8 1.4-2.7 2.8-2.7 4.5 0 1.8 1.3 3.2 3 3.2s3-1.4 3-3.2c0-2-1.5-3.4-3.3-4.5z"
            fill="#FFFFFF"
          />
        </svg>
      );
    case 'HAHA':
      return (
        <svg viewBox="0 0 40 40" width={size} height={size} className="drop-shadow-xs">
          <defs>
            <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#FFE169" />
              <stop offset="100%" stopColor="#F59E0B" />
            </linearGradient>
          </defs>
          <circle cx="20" cy="20" r="20" fill={`url(#${gradId})`} />
          {/* Squinting happy eyes */}
          <path d="M10.5 16.5l4-2-4-2" fill="none" stroke="#2D2006" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M29.5 16.5l-4-2 4-2" fill="none" stroke="#2D2006" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
          {/* Open laughing mouth */}
          <path d="M11.5 21.5h17c0 5.8-3.8 9.8-8.5 9.8s-8.5-4-8.5-9.8z" fill="#2D2006" />
          <path d="M15.2 28.4c1.3-1.3 3-2 4.8-2s3.5.7 4.8 2c-1.4 1.1-3 1.7-4.8 1.7s-3.4-.6-4.8-1.7z" fill="#F43F5E" />
        </svg>
      );
    case 'WOW':
      return (
        <svg viewBox="0 0 40 40" width={size} height={size} className="drop-shadow-xs">
          <defs>
            <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#FFE169" />
              <stop offset="100%" stopColor="#F59E0B" />
            </linearGradient>
          </defs>
          <circle cx="20" cy="20" r="20" fill={`url(#${gradId})`} />
          <path d="M11 11.5c1.5-1.3 3.5-1.3 5 0M24 11.5c1.5-1.3 3.5-1.3 5 0" stroke="#2D2006" strokeWidth="2" strokeLinecap="round" fill="none" />
          <ellipse cx="14" cy="17.2" rx="2.2" ry="3" fill="#2D2006" />
          <ellipse cx="26" cy="17.2" rx="2.2" ry="3" fill="#2D2006" />
          <ellipse cx="20" cy="27.2" rx="4.2" ry="5.5" fill="#2D2006" />
        </svg>
      );
    case 'SAD':
      return (
        <svg viewBox="0 0 40 40" width={size} height={size} className="drop-shadow-xs">
          <defs>
            <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#FFE169" />
              <stop offset="100%" stopColor="#F59E0B" />
            </linearGradient>
          </defs>
          <circle cx="20" cy="20" r="20" fill={`url(#${gradId})`} />
          <path d="M10.5 15c1.8-.3 3.5-1.3 4.5-2.6M29.5 15c-1.8-.3-3.5-1.3-4.5-2.6" stroke="#2D2006" strokeWidth="2" strokeLinecap="round" fill="none" />
          <circle cx="14.2" cy="19.2" r="2.2" fill="#2D2006" />
          <circle cx="25.8" cy="19.2" r="2.2" fill="#2D2006" />
          <path d="M14.5 29c1.5-2.2 3.4-3.1 5.5-3.1s4 .9 5.5 3.1" stroke="#2D2006" strokeWidth="2.3" strokeLinecap="round" fill="none" />
          {/* Tear drop */}
          <path d="M29.5 21.5c0 0 3.2 4.1 3.2 6a3.2 3.2 0 11-6.4 0c0-1.9 3.2-6 3.2-6z" fill="#38BDF8" />
        </svg>
      );
    case 'ANGRY':
      return (
        <svg viewBox="0 0 40 40" width={size} height={size} className="drop-shadow-xs">
          <defs>
            <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#EF4444" />
              <stop offset="55%" stopColor="#F97316" />
              <stop offset="100%" stopColor="#FBBF24" />
            </linearGradient>
          </defs>
          <circle cx="20" cy="20" r="20" fill={`url(#${gradId})`} />
          <path d="M10.5 16l6.2 3.1M29.5 16l-6.2 3.1" stroke="#2D2006" strokeWidth="2.3" strokeLinecap="round" />
          <circle cx="14.4" cy="21" r="2.1" fill="#2D2006" />
          <circle cx="25.6" cy="21" r="2.1" fill="#2D2006" />
          <path d="M14.5 29.2c1.8-1.5 3.6-2 5.5-2s3.7.5 5.5 2" stroke="#2D2006" strokeWidth="2.4" strokeLinecap="round" fill="none" />
        </svg>
      );
  }
};

interface FacebookReactionTriggerProps {
  viewerReaction?: CommunityReactionType | null;
  onReact: (reaction: CommunityReactionType) => void;
}

export const FacebookReactionTrigger: React.FC<FacebookReactionTriggerProps> = ({
  viewerReaction,
  onReact,
}) => {
  const { t } = useTranslation();
  const prefersReduced = useReducedMotion();
  const [trayOpen, setTrayOpen] = useState(false);
  const [hoveredType, setHoveredType] = useState<CommunityReactionType | null>(null);
  const openTimerRef = useRef<number | null>(null);
  const closeTimerRef = useRef<number | null>(null);
  const longPressTimerRef = useRef<number | null>(null);
  const suppressedClickRef = useRef(false);

  const clearTimers = () => {
    if (openTimerRef.current) {
      window.clearTimeout(openTimerRef.current);
      openTimerRef.current = null;
    }
    if (closeTimerRef.current) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
    if (longPressTimerRef.current) {
      window.clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
  };

  useEffect(() => () => clearTimers(), []);

  const handleMouseEnter = () => {
    if (closeTimerRef.current) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
    if (!trayOpen && !openTimerRef.current) {
      openTimerRef.current = window.setTimeout(() => {
        openTimerRef.current = null;
        setTrayOpen(true);
      }, 150);
    }
  };

  const handleMouseLeave = () => {
    if (openTimerRef.current) {
      window.clearTimeout(openTimerRef.current);
      openTimerRef.current = null;
    }
    if (!closeTimerRef.current) {
      closeTimerRef.current = window.setTimeout(() => {
        closeTimerRef.current = null;
        setTrayOpen(false);
        setHoveredType(null);
      }, 240);
    }
  };

  const handlePrimaryButtonClick = () => {
    if (suppressedClickRef.current) {
      suppressedClickRef.current = false;
      return;
    }
    clearTimers();
    setTrayOpen(false);
    setHoveredType(null);
    // Toggle off the current reaction if already set; otherwise apply LIKE
    onReact(viewerReaction ?? 'LIKE');
  };

  const handleSelectReaction = (type: CommunityReactionType) => {
    clearTimers();
    setTrayOpen(false);
    setHoveredType(null);
    onReact(type);
  };

  const handleTouchStart = () => {
    suppressedClickRef.current = false;
    longPressTimerRef.current = window.setTimeout(() => {
      longPressTimerRef.current = null;
      suppressedClickRef.current = true;
      setTrayOpen(true);
    }, 360);
  };

  const handleTouchEnd = () => {
    if (longPressTimerRef.current) {
      window.clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
  };

  const activeMeta = viewerReaction ? REACTION_META_MAP[viewerReaction] : null;

  return (
    <div
      className="relative flex"
      onMouseEnter={handleMouseEnter}
      onMouseLeave={handleMouseLeave}
    >
      {/* Floating Facebook-style Reaction Picker with invisible hover bridge */}
      <AnimatePresence>
        {trayOpen && (
          <motion.div
            initial={prefersReduced ? false : { opacity: 0, y: 10, scale: 0.9 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={prefersReduced ? { opacity: 0 } : { opacity: 0, y: 8, scale: 0.92 }}
            transition={{ duration: 0.18, ease: EXPO_EASE }}
            onMouseEnter={handleMouseEnter}
            className="absolute bottom-full left-0 z-40 pb-2.5"
          >
            <div
              role="toolbar"
              aria-label={t('userExtra.reactions.pickerAria')}
              className="grid w-max max-w-[calc(100vw-4rem)] grid-cols-4 items-center gap-1 rounded-2xl border border-neutral-200/95 bg-white/98 px-2 py-2 sm:flex sm:max-w-none sm:gap-1.5 sm:rounded-full sm:px-2.5 sm:py-1.5 shadow-[0_12px_32px_rgba(15,23,42,0.18)] backdrop-blur-md"
            >
              {FACEBOOK_REACTIONS.map((item, idx) => {
                const isHovered = hoveredType === item.type;
                const isSelected = viewerReaction === item.type;
                return (
                  <motion.button
                    key={item.type}
                    type="button"
                    aria-label={item.label}
                    aria-pressed={isSelected}
                    onMouseEnter={() => setHoveredType(item.type)}
                    onMouseLeave={() => setHoveredType((cur) => (cur === item.type ? null : cur))}
                    onClick={(e) => {
                      e.stopPropagation();
                      handleSelectReaction(item.type);
                    }}
                    initial={prefersReduced ? false : { opacity: 0, y: 10, scale: 0.55 }}
                    animate={{
                      opacity: 1,
                      y: isHovered ? -9 : 0,
                      scale: isHovered ? 1.38 : 1,
                    }}
                    transition={{
                      type: 'spring',
                      stiffness: 460,
                      damping: 22,
                      delay: isHovered ? 0 : idx * 0.02,
                    }}
                    className={`relative flex h-11 w-11 shrink-0 cursor-pointer sm:h-9 sm:w-9 items-center justify-center rounded-full focus:outline-none ${
                      isSelected ? 'ring-2 ring-[#16422C]/40 ring-offset-1' : ''
                    }`}
                  >
                    <AnimatePresence>
                      {isHovered && (
                        <motion.span
                          initial={{ opacity: 0, y: 4, scale: 0.85 }}
                          animate={{ opacity: 1, y: 0, scale: 1 }}
                          exit={{ opacity: 0, y: 3, scale: 0.85 }}
                          transition={{ duration: 0.12 }}
                          className="pointer-events-none absolute -top-7 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full bg-neutral-900 px-2 py-0.5 text-[10px] font-bold text-white shadow-sm"
                        >
                          {item.label}
                        </motion.span>
                      )}
                    </AnimatePresence>
                    <ReactionSvgIcon type={item.type} size={34} />
                  </motion.button>
                );
              })}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Primary "Like" button */}
      <motion.button
        type="button"
        whileTap={prefersReduced ? undefined : { scale: 0.94 }}
        onClick={handlePrimaryButtonClick}
        onTouchStart={handleTouchStart}
        onTouchEnd={handleTouchEnd}
        className={`flex min-h-11 w-full cursor-pointer sm:min-h-0 items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-semibold transition ${
          activeMeta
            ? activeMeta.activeBgClass
            : 'text-neutral-600 hover:bg-[#F4F7F5] hover:text-[#16422C]'
        }`}
      >
        {activeMeta ? (
          <>
            <ReactionSvgIcon type={activeMeta.type} size={18} />
            <span className="font-bold">{activeMeta.label}</span>
          </>
        ) : (
          <>
            <ThumbsUp className="h-3.5 w-3.5" />
            <span>{t('userExtra.reactions.LIKE')}</span>
          </>
        )}
      </motion.button>
    </div>
  );
};

export const FacebookReactionSummary: React.FC<{ post: CommunityPostItem }> = ({ post }) => {
  const { t } = useTranslation();
  const counts: Array<{ meta: ReactionMeta; count: number }> = [
    { meta: REACTION_META_MAP.LIKE, count: post.likeCount ?? 0 },
    { meta: REACTION_META_MAP.LOVE, count: post.loveCount ?? 0 },
    { meta: REACTION_META_MAP.FIRE, count: post.fireCount ?? 0 },
    { meta: REACTION_META_MAP.HAHA, count: post.hahaCount ?? 0 },
    { meta: REACTION_META_MAP.WOW, count: post.wowCount ?? 0 },
    { meta: REACTION_META_MAP.SAD, count: post.sadCount ?? 0 },
    { meta: REACTION_META_MAP.ANGRY, count: post.angryCount ?? 0 },
  ]
    .filter((entry) => entry.count > 0)
    .sort((a, b) => b.count - a.count);

  const totalCount = counts.reduce((sum, entry) => sum + entry.count, 0);

  if (totalCount === 0) {
    return <span className="text-[11.5px] text-neutral-400">{t('userExtra.reactions.beFirst')}</span>;
  }

  const topIcons = counts.slice(0, 3);
  const breakdownTooltip = counts.map((c) => `${c.meta.label}: ${c.count}`).join(' · ');

  return (
    <div
      title={breakdownTooltip}
      className="group inline-flex cursor-default items-center gap-2 text-xs text-neutral-600"
    >
      <div className="flex items-center -space-x-1.5">
        {topIcons.map((entry, idx) => (
          <span
            key={entry.meta.type}
            style={{ zIndex: 10 - idx }}
            className="inline-flex h-5 w-5 items-center justify-center rounded-full ring-2 ring-white"
          >
            <ReactionSvgIcon type={entry.meta.type} size={18} />
          </span>
        ))}
      </div>
      <span className="font-semibold text-neutral-700 group-hover:underline">
        {post.viewerReaction && totalCount > 1
          ? t('userExtra.reactions.youAndOthers', { count: totalCount - 1 })
          : post.viewerReaction && totalCount === 1
          ? t('userExtra.reactions.you')
          : totalCount}
      </span>
      <span className="hidden sm:inline text-[11px] text-neutral-400">
        ({counts.slice(0, 3).map((c) => `${c.meta.label} ${c.count}`).join(', ')})
      </span>
    </div>
  );
};
