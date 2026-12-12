import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  AlertCircle,
  Clock,
  Info,
  Loader2,
  MapPin,
  MessageSquare,
  RotateCcw,
  Send,
  Sparkles,
  Users,
} from 'lucide-react';
import type { AuthSession, PublishedListing } from '@shared/types/marketplace';
import type { AdvisorCourt, AdvisorReply } from '@shared/types/courtAdvisor';
import { courtAdvisorApi } from '@shared/api/courtAdvisorApi';
import { resolveCourtThumbnail } from '@shared/data/courtServicesData';

interface CourtAdvisorPanelProps {
  session: AuthSession | null;
  contextListing: PublishedListing | null;
  listings: PublishedListing[];
  onMessageVenue: (tenantId: string) => void;
  onSwitchToStaffTab: () => void;
}

interface AdvisorTurn {
  id: string;
  sender: 'USER' | 'AI';
  text: string;
  courts?: AdvisorCourt[];
  followUpQuestions?: string[];
  generatedAt?: string;
}

type ConfigState = 'IDLE' | 'LOADING' | 'ENABLED' | 'DISABLED' | 'ERROR';

function formatAdvisorVnd(amount: number, isEn: boolean): string {
  const safe = Number.isFinite(amount) ? Math.max(0, Math.round(amount)) : 0;
  return `${new Intl.NumberFormat(isEn ? 'en-US' : 'vi-VN', {
    maximumFractionDigits: 0,
  }).format(safe)} VND`;
}

function formatReplyTime(iso: string | undefined, isEn: boolean): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return new Intl.DateTimeFormat(isEn ? 'en-US' : 'vi-VN', {
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
    timeZone: 'Asia/Ho_Chi_Minh',
  }).format(d);
}

const PROMPT_KEYS = [
  'courtAdvisor.prompts.badminton',
  'courtAdvisor.prompts.football',
  'courtAdvisor.prompts.pickleball',
  'courtAdvisor.prompts.metered',
] as const;

export const CourtAdvisorPanel: React.FC<CourtAdvisorPanelProps> = ({
  session,
  contextListing,
  listings,
  onMessageVenue,
  onSwitchToStaffTab,
}) => {
  const { t, i18n } = useTranslation();
  const isEn = (i18n.resolvedLanguage || i18n.language || 'vi').startsWith('en');
  const langCode: 'vi' | 'en' = isEn ? 'en' : 'vi';

  const sessionUserId = session?.userId ?? null;
  const sessionToken = session?.accessToken ?? null;
  const hasRealUserSession = Boolean(
    sessionUserId &&
      sessionToken &&
      Array.isArray(session?.roles) &&
      session.roles.some((r) => r.roleCode === 'USER')
  );

  const [configState, setConfigState] = useState<ConfigState>('IDLE');
  const [configRetry, setConfigRetry] = useState(0);

  const [conversationId, setConversationId] = useState<string | null>(null);
  const [turns, setTurns] = useState<AdvisorTurn[]>([]);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState('');
  const [failedPrompt, setFailedPrompt] = useState<string | null>(null);

  const activeChatAbortRef = useRef<AbortController | null>(null);
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  const listingsByGroupId = useMemo(() => {
    const map = new Map<string, PublishedListing>();
    for (const item of listings) {
      map.set(item.groupId, item);
    }
    return map;
  }, [listings]);

  // Reset conversation strictly on session user/token change & abort any in-flight turn
  useEffect(() => {
    activeChatAbortRef.current?.abort();
    activeChatAbortRef.current = null;
    setConversationId(null);
    setTurns([]);
    setDraft('');
    setSending(false);
    setSendError('');
    setFailedPrompt(null);
  }, [sessionUserId, sessionToken]);

  // Abort in-flight advisor request on unmount
  useEffect(() => {
    return () => {
      activeChatAbortRef.current?.abort();
      activeChatAbortRef.current = null;
    };
  }, []);

  // Query advisor availability when authenticated as a real USER
  useEffect(() => {
    if (!hasRealUserSession) {
      setConfigState('IDLE');
      return;
    }
    const controller = new AbortController();
    setConfigState('LOADING');
    courtAdvisorApi
      .config(controller.signal)
      .then((res) => {
        if (!controller.signal.aborted) {
          setConfigState(res?.enabled ? 'ENABLED' : 'DISABLED');
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setConfigState('ERROR');
        }
      });
    return () => controller.abort();
  }, [hasRealUserSession, sessionUserId, sessionToken, configRetry]);

  // Smooth scroll transcript to newest turn
  useEffect(() => {
    const el = scrollContainerRef.current;
    if (!el) return;
    const raf = window.requestAnimationFrame(() => {
      el.scrollTop = el.scrollHeight;
    });
    return () => window.cancelAnimationFrame(raf);
  }, [turns.length, sending]);

  const handleResetConversation = useCallback(() => {
    activeChatAbortRef.current?.abort();
    activeChatAbortRef.current = null;
    setConversationId(null);
    setTurns([]);
    setDraft('');
    setSending(false);
    setSendError('');
    setFailedPrompt(null);
    textareaRef.current?.focus();
  }, []);

  const submitPrompt = useCallback(
    async (rawText: string) => {
      const trimmed = rawText.trim();
      if (!trimmed || sending || !hasRealUserSession || configState !== 'ENABLED') return;

      activeChatAbortRef.current?.abort();
      const controller = new AbortController();
      activeChatAbortRef.current = controller;

      setSending(true);
      setSendError('');
      setFailedPrompt(null);

      const userTurnId = `user-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      setTurns((prev) => [...prev, { id: userTurnId, sender: 'USER', text: trimmed }]);
      setDraft('');

      try {
        const reply: AdvisorReply = await courtAdvisorApi.chat(
          {
            message: trimmed,
            conversationId: conversationId ?? undefined,
            language: langCode,
            contextGroupId: contextListing?.groupId ?? undefined,
          },
          controller.signal
        );

        if (controller.signal.aborted) return;

        setConversationId(reply.conversationId || conversationId);
        const safeCourts = Array.isArray(reply.courts) ? reply.courts.slice(0, 4) : [];
        const safeFollowUps = Array.isArray(reply.followUpQuestions)
          ? reply.followUpQuestions.filter((q): q is string => typeof q === 'string' && q.trim().length > 0).slice(0, 4)
          : [];

        setTurns((prev) => [
          ...prev,
          {
            id: `ai-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
            sender: 'AI',
            text: typeof reply.answer === 'string' ? reply.answer : '',
            courts: safeCourts,
            followUpQuestions: safeFollowUps,
            generatedAt: reply.generatedAt,
          },
        ]);
      } catch (err) {
        if (controller.signal.aborted) return;
        setTurns((prev) => prev.filter((item) => item.id !== userTurnId));
        setDraft(trimmed);
        setFailedPrompt(trimmed);
        setSendError(
          err instanceof Error && err.message.trim()
            ? err.message
            : t('courtAdvisor.sendErrorFallback')
        );
      } finally {
        if (activeChatAbortRef.current === controller) {
          activeChatAbortRef.current = null;
          setSending(false);
        }
      }
    },
    [
      sending,
      hasRealUserSession,
      configState,
      conversationId,
      langCode,
      contextListing?.groupId,
      t,
    ]
  );

  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void submitPrompt(draft);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      void submitPrompt(draft);
    }
  };

  const resolveCourtImage = (court: AdvisorCourt): string => {
    const matched = listingsByGroupId.get(court.groupId);
    const matchedThumb = matched?.imageUrl || matched?.galleryImages?.[0];
    return resolveCourtThumbnail(matchedThumb, court.sportName || court.sportCode);
  };

  // Signed-out / non-USER view
  if (!hasRealUserSession) {
    return (
      <div className="flex h-[min(74dvh,560px)] flex-col items-center justify-center bg-[#FAFBF9] px-6 py-10 text-center">
        <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#16422C] text-[#E7F7D4] shadow-xs">
          <Sparkles className="h-5 w-5" aria-hidden="true" />
        </div>
        <span className="mt-3 inline-flex items-center gap-1 rounded-full bg-[#E7F7D4] px-2.5 py-0.5 text-[10.5px] font-bold uppercase tracking-wider text-[#16422C]">
          {t('courtAdvisor.aiBadge')} · {t('courtAdvisor.title')}
        </span>
        <h3 className="mt-3 max-w-md text-base font-bold text-[#0F172A]">
          {t('courtAdvisor.guestTitle')}
        </h3>
        <p className="mt-2 max-w-md text-xs leading-relaxed text-neutral-600">
          {t('courtAdvisor.guestBody')}
        </p>
        <button
          type="button"
          onClick={onSwitchToStaffTab}
          className="mt-5 inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-full border border-[#16422C]/25 bg-white px-5 py-2 text-xs font-semibold text-[#16422C] transition hover:bg-[#F4F8F4] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#16422C]"
        >
          <MessageSquare className="h-3.5 w-3.5" aria-hidden="true" />
          <span>{t('courtAdvisor.switchToStaffBtn')}</span>
        </button>
      </div>
    );
  }

  // Checking config
  if (configState === 'IDLE' || configState === 'LOADING') {
    return (
      <div
        role="status"
        className="flex h-[min(74dvh,560px)] flex-col items-center justify-center gap-3 bg-[#FAFBF9] px-6 py-10 text-center text-xs text-neutral-600"
      >
        <Loader2 className="h-6 w-6 animate-spin text-[#16422C]" aria-hidden="true" />
        <span>{t('courtAdvisor.checkingConfig')}</span>
      </div>
    );
  }

  // Disabled / unavailable cleanly without technical jargon
  if (configState === 'DISABLED') {
    return (
      <div className="flex h-[min(74dvh,560px)] flex-col items-center justify-center bg-[#FAFBF9] px-6 py-10 text-center">
        <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-[#16422C]/15 bg-[#F4F8F4] text-[#16422C]">
          <Sparkles className="h-5 w-5" aria-hidden="true" />
        </div>
        <h3 className="mt-4 max-w-md text-base font-bold text-[#0F172A]">
          {t('courtAdvisor.unavailableTitle')}
        </h3>
        <p className="mt-2 max-w-md text-xs leading-relaxed text-neutral-600">
          {t('courtAdvisor.unavailableBody')}
        </p>
        <button
          type="button"
          onClick={onSwitchToStaffTab}
          className="mt-5 inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-full bg-[#16422C] px-5 py-2.5 text-xs font-semibold text-white transition hover:bg-[#0F172A] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#16422C]"
        >
          <MessageSquare className="h-3.5 w-3.5 text-[#E7F7D4]" aria-hidden="true" />
          <span>{t('courtAdvisor.switchToStaffBtn')}</span>
        </button>
      </div>
    );
  }

  // Config fetch error
  if (configState === 'ERROR') {
    return (
      <div className="flex h-[min(74dvh,560px)] flex-col items-center justify-center bg-[#FAFBF9] px-6 py-10 text-center">
        <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-rose-200 bg-rose-50 text-rose-700">
          <AlertCircle className="h-5 w-5" aria-hidden="true" />
        </div>
        <h3 className="mt-4 max-w-md text-base font-bold text-[#0F172A]">
          {t('courtAdvisor.configErrorTitle')}
        </h3>
        <p className="mt-2 max-w-md text-xs leading-relaxed text-neutral-600">
          {t('courtAdvisor.unavailableBody')}
        </p>
        <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
          <button
            type="button"
            onClick={() => setConfigRetry((v) => v + 1)}
            className="inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-full bg-[#16422C] px-5 py-2 text-xs font-semibold text-white transition hover:bg-[#0F172A]"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{t('courtAdvisor.retryBtn')}</span>
          </button>
          <button
            type="button"
            onClick={onSwitchToStaffTab}
            className="inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-full border border-neutral-300 bg-white px-4 py-2 text-xs font-semibold text-[#0F172A] transition hover:border-[#16422C]"
          >
            <MessageSquare className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{t('courtAdvisor.switchToStaffBtn')}</span>
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex h-[min(74dvh,580px)] flex-col bg-[#FAFBF9]">
      {/* Sub-header: clear AI identity + reset conversation + optional context chip */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-neutral-200/80 bg-white px-4 py-2.5 sm:px-5">
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[#16422C] px-2.5 py-0.5 text-[10.5px] font-bold uppercase tracking-wider text-[#E7F7D4]">
            <Sparkles className="h-3 w-3" aria-hidden="true" />
            <span>{t('courtAdvisor.aiBadge')}</span>
          </span>
          <span className="truncate text-xs font-semibold text-[#0F172A]">
            {t('courtAdvisor.title')}
          </span>
          {contextListing && (
            <span className="hidden max-w-[200px] truncate rounded-full border border-[#16422C]/20 bg-[#F4F8F4] px-2.5 py-0.5 text-[11px] font-medium text-[#16422C] sm:inline-block">
              {t('courtAdvisor.contextChip', { name: contextListing.groupName })}
            </span>
          )}
        </div>

        {turns.length > 0 && (
          <button
            type="button"
            onClick={handleResetConversation}
            className="inline-flex min-h-9 shrink-0 cursor-pointer items-center gap-1.5 rounded-full border border-neutral-200 bg-[#FAFBF9] px-3 py-1 text-[11px] font-semibold text-neutral-700 transition hover:border-[#16422C] hover:text-[#16422C] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#16422C]"
          >
            <RotateCcw className="h-3 w-3" aria-hidden="true" />
            <span>{t('courtAdvisor.newChatBtn')}</span>
          </button>
        )}
      </div>

      {/* Explicit non-staff / non-booking disclosure strip */}
      <div className="flex items-start gap-2 border-b border-[#16422C]/10 bg-[#F4F8F4] px-4 py-2 text-[11px] leading-snug text-[#16422C] sm:px-5">
        <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span>{t('courtAdvisor.notStaffDisclaimer')}</span>
      </div>

      {/* Scrollable Transcript */}
      <div
        ref={scrollContainerRef}
        className="min-h-0 flex-1 space-y-4 overflow-y-auto px-4 py-4 sm:px-5"
      >
        {turns.length === 0 ? (
          <div className="mx-auto max-w-xl py-3">
            <div className="rounded-3xl border border-[#16422C]/15 bg-white p-5 shadow-2xs">
              <div className="flex items-center gap-2.5">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-2xl bg-[#16422C] text-[#E7F7D4]">
                  <Sparkles className="h-4 w-4" aria-hidden="true" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-[#0F172A]">
                    {t('courtAdvisor.welcomeHeading')}
                  </h3>
                  <p className="mt-0.5 text-xs text-neutral-600">
                    {t('courtAdvisor.welcomeSub')}
                  </p>
                </div>
              </div>

              <div className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-2">
                {PROMPT_KEYS.map((key) => {
                  const promptText = t(key);
                  return (
                    <button
                      key={key}
                      type="button"
                      disabled={sending}
                      onClick={() => void submitPrompt(promptText)}
                      className="cursor-pointer rounded-2xl border border-neutral-200 bg-[#FAFBF9] px-3.5 py-2.5 text-left text-xs font-medium leading-snug text-[#0F172A] transition hover:border-[#16422C] hover:bg-[#F4F8F4] disabled:cursor-not-allowed disabled:opacity-55 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#16422C]"
                    >
                      {promptText}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        ) : (
          turns.map((turn) =>
            turn.sender === 'USER' ? (
              <div key={turn.id} className="flex justify-end">
                <div className="max-w-[85%] rounded-2xl rounded-br-sm bg-[#16422C] px-4 py-2.5 text-xs leading-relaxed text-white shadow-2xs sm:max-w-[75%]">
                  <span className="sr-only">{t('courtAdvisor.youLabel')}: </span>
                  <p className="whitespace-pre-wrap break-words">{turn.text}</p>
                </div>
              </div>
            ) : (
              <div key={turn.id} className="space-y-3">
                <div className="flex items-start gap-2.5">
                  <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-xl bg-[#E7F7D4] text-[#16422C]">
                    <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                  </div>
                  <div className="min-w-0 flex-1 space-y-3">
                    <div className="max-w-2xl rounded-2xl rounded-tl-sm border border-neutral-200/90 bg-white px-4 py-3 text-xs leading-relaxed text-[#0F172A] shadow-2xs">
                      <div className="mb-1 flex items-center justify-between gap-2 text-[10.5px] font-bold uppercase tracking-wider text-[#16422C]">
                        <span>{t('courtAdvisor.aiLabel')}</span>
                        {turn.generatedAt && (
                          <span className="font-normal normal-case tabular-nums text-neutral-400">
                            {formatReplyTime(turn.generatedAt, isEn)}
                          </span>
                        )}
                      </div>
                      {/* Plain text strictly (no HTML rendering) */}
                      <p className="whitespace-pre-wrap break-words text-[13px] leading-relaxed text-[#0F172A]">
                        {turn.text}
                      </p>
                    </div>

                    {/* Backend-supplied recommended court cards (max 4) */}
                    {turn.courts && turn.courts.length > 0 && (
                      <div className="space-y-2.5">
                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                          {turn.courts.map((court) => {
                            const isMetered = court.rentalMode === 'METERED';
                            const priceStr = formatAdvisorVnd(court.basePrice, isEn);
                            const validCounts = Array.isArray(court.playerCounts)
                              ? court.playerCounts.filter((n) => typeof n === 'number' && n > 0)
                              : [];
                            return (
                              <article
                                key={court.groupId}
                                className="flex flex-col overflow-hidden rounded-2xl border border-neutral-200 bg-white shadow-2xs"
                              >
                                <div className="relative h-28 w-full overflow-hidden bg-neutral-100">
                                  <img
                                    src={resolveCourtImage(court)}
                                    alt={`${court.groupName} — ${court.venueName}`}
                                    loading="lazy"
                                    className="h-full w-full object-cover"
                                  />
                                  <span className="absolute left-2.5 top-2.5 rounded-full bg-[#0F172A]/85 px-2.5 py-0.5 text-[10px] font-bold text-[#E7F7D4] backdrop-blur-xs">
                                    {court.sportName}
                                  </span>
                                  {isMetered && (
                                    <span className="absolute right-2.5 top-2.5 rounded-full bg-[#E7F7D4] px-2 py-0.5 text-[10px] font-bold text-[#16422C]">
                                      {t('courtAdvisor.meteredBadge')}
                                    </span>
                                  )}
                                </div>

                                <div className="flex flex-1 flex-col justify-between p-3.5 text-xs">
                                  <div className="space-y-1.5">
                                    <h4 className="font-bold leading-snug text-[#0F172A]">
                                      {court.groupName}
                                    </h4>
                                    <div className="flex items-start gap-1 text-[11px] font-medium text-neutral-700">
                                      <MapPin
                                        className="mt-0.5 h-3 w-3 shrink-0 text-[#16422C]"
                                        aria-hidden="true"
                                      />
                                      <span className="leading-snug">
                                        {court.venueName}
                                        {court.venueAddress ? ` · ${court.venueAddress}` : ''}
                                      </span>
                                    </div>

                                    <div className="rounded-xl bg-[#FAFBF9] px-2.5 py-1.5 text-[11px]">
                                      <div className="flex items-center gap-1 font-bold text-[#16422C] tabular-nums">
                                        <Clock className="h-3 w-3 shrink-0" aria-hidden="true" />
                                        <span>
                                          {isMetered
                                            ? t('courtAdvisor.referencePriceMetered', {
                                                price: priceStr,
                                                minutes: court.slotMinutes,
                                              })
                                            : t('courtAdvisor.referencePricePerSlot', {
                                                price: priceStr,
                                                minutes: court.slotMinutes,
                                              })}
                                        </span>
                                      </div>
                                      <div className="mt-0.5 text-[10.5px] text-neutral-500">
                                        {t('courtAdvisor.notFinalQuoteNote')}
                                      </div>
                                    </div>

                                    {validCounts.length > 0 && (
                                      <div className="flex items-center gap-1 text-[11px] text-neutral-600 tabular-nums">
                                        <Users className="h-3 w-3 shrink-0 text-neutral-400" aria-hidden="true" />
                                        <span>
                                          {t('courtAdvisor.playersSupport', {
                                            counts: validCounts.join(', '),
                                          })}
                                        </span>
                                      </div>
                                    )}
                                  </div>

                                  <div className="mt-3 pt-2 border-t border-neutral-100">
                                    <button
                                      type="button"
                                      onClick={() => onMessageVenue(court.tenantId)}
                                      className="inline-flex min-h-10 w-full cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-[#16422C] px-3 py-2 text-xs font-semibold text-white transition hover:bg-[#0F172A] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#16422C]"
                                    >
                                      <MessageSquare className="h-3.5 w-3.5 text-[#E7F7D4]" aria-hidden="true" />
                                      <span>{t('courtAdvisor.messageVenueBtn')}</span>
                                    </button>
                                  </div>
                                </div>
                              </article>
                            );
                          })}
                        </div>

                        <p className="rounded-xl border border-amber-200/80 bg-amber-50/70 px-3 py-2 text-[11px] leading-relaxed text-amber-950">
                          {t('courtAdvisor.availabilityNote')}
                        </p>
                      </div>
                    )}

                    {/* Follow-up suggestion chips */}
                    {turn.followUpQuestions && turn.followUpQuestions.length > 0 && (
                      <div className="space-y-1.5">
                        <div className="text-[10.5px] font-semibold uppercase tracking-wide text-neutral-500">
                          {t('courtAdvisor.followUpHeading')}
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          {turn.followUpQuestions.map((question, idx) => (
                            <button
                              key={`${turn.id}-fu-${idx}`}
                              type="button"
                              disabled={sending}
                              onClick={() => void submitPrompt(question)}
                              className="min-h-9 cursor-pointer rounded-full border border-[#16422C]/25 bg-white px-3 py-1.5 text-left text-[11px] font-medium text-[#16422C] transition hover:bg-[#F4F8F4] disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#16422C]"
                            >
                              {question}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )
          )
        )}

        {sending && (
          <div role="status" className="flex items-center gap-2.5 text-xs text-neutral-600">
            <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-xl bg-[#E7F7D4] text-[#16422C]">
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
            </div>
            <span>{t('courtAdvisor.thinkingLabel')}</span>
          </div>
        )}
      </div>

      {/* Error banner with Retry preserving draft */}
      {sendError && (
        <div
          role="alert"
          className="mx-4 mb-2 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-900 sm:mx-5"
        >
          <span className="min-w-0 flex-1 font-medium">{sendError}</span>
          {failedPrompt && (
            <button
              type="button"
              disabled={sending}
              onClick={() => void submitPrompt(failedPrompt)}
              className="inline-flex min-h-8 shrink-0 cursor-pointer items-center gap-1 rounded-full bg-rose-700 px-3 py-1 text-[11px] font-semibold text-white hover:bg-rose-800 disabled:opacity-55"
            >
              <RotateCcw className="h-3 w-3" aria-hidden="true" />
              <span>{t('courtAdvisor.retryBtn')}</span>
            </button>
          )}
        </div>
      )}

      {/* Composer footer */}
      <form
        onSubmit={handleFormSubmit}
        className="border-t border-neutral-200/80 bg-white px-3.5 py-3 sm:px-5"
      >
        <div className="flex items-end gap-2">
          <label htmlFor="court-advisor-input" className="sr-only">
            {t('courtAdvisor.inputLabel')}
          </label>
          <textarea
            ref={textareaRef}
            id="court-advisor-input"
            rows={2}
            value={draft}
            disabled={sending}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder={t('courtAdvisor.inputPlaceholder')}
            className="min-h-11 max-h-28 flex-1 resize-none rounded-2xl border border-neutral-200 bg-[#FAFBF9] px-3.5 py-2.5 text-xs text-[#0F172A] placeholder:text-neutral-400 focus:border-[#16422C] focus:bg-white focus:outline-none disabled:opacity-60"
          />
          <button
            type="submit"
            disabled={sending || !draft.trim()}
            aria-label={sending ? t('courtAdvisor.sendingBtn') : t('courtAdvisor.sendBtn')}
            className="inline-flex min-h-11 shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-2xl bg-[#16422C] px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-[#0F172A] disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#16422C]"
          >
            {sending ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            ) : (
              <Send className="h-4 w-4 text-[#E7F7D4]" aria-hidden="true" />
            )}
            <span className="hidden sm:inline">
              {sending ? t('courtAdvisor.sendingBtn') : t('courtAdvisor.sendBtn')}
            </span>
          </button>
        </div>
      </form>
    </div>
  );
};
