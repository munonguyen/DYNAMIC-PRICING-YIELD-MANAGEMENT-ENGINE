import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { CalendarDays, FolderKanban, Plus, Search, X } from 'lucide-react';
import type {
  AppPageId,
  AuthSession,
  NewsArticleItem,
  NewsCategory,
  NewsPublishingContext,
  PublishNewsArticle,
  RoleCode,
} from '@shared/types/marketplace';
import { EXPO_EASE, ScrollReveal } from '@shared/components/ui/motionPrimitives';
import { ActionButton } from '@shared/components/ui/FairwayControls';
import { marketplaceApi } from '@shared/api/marketplaceApi';
import { newsEventsApi } from '@shared/api/newsEventsApi';
import '../components/news/newsEditorial.css';
import {
  ALL_NEWS_CATEGORIES,
  buildNewsFeedPlan,
  deriveEventTemporalStatus,
  type EventStatusFilter,
} from '../components/news/newsEventHelpers';
import {
  DynamicNewsCard,
  EventScheduleRail,
  NewsHeroStage,
} from '../components/news/NewsEventCards';
import { VenueNewsBoard, type VenueDraft } from '../components/news/VenueNewsBoard';
import { NewsArticleDetailView } from '../components/news/NewsArticleDetailView';
import {
  MyPublishedNewsPanel,
  NewsEventComposer,
} from '../components/news/NewsEventComposer';

interface NewsPageProps {
  activeRole: RoleCode;
  session: AuthSession | null;
  onNavigate: (page: AppPageId) => void;
}

const EVENT_STATUS_FILTERS: EventStatusFilter[] = [
  'ALL',
  'UPCOMING',
  'ONGOING',
  'ENDED',
  'CANCELLED',
];

function readArticleSlug(): string {
  const raw = window.location.hash.slice(1);
  if (!raw) return '';
  try {
    return decodeURIComponent(raw);
  } catch {
    return raw;
  }
}

export const NewsPage: React.FC<NewsPageProps> = ({
  session,
  onNavigate,
}) => {
  const { t, i18n } = useTranslation();
  const prefersReduced = useReducedMotion();
  const currentLang = i18n.resolvedLanguage || i18n.language || 'vi';

  const [selectedCategory, setSelectedCategory] = useState<NewsCategory | 'ALL'>('ALL');
  const [statusFilter, setStatusFilter] = useState<EventStatusFilter>('ALL');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [slug, setSlug] = useState(readArticleSlug);

  const [articles, setArticles] = useState<NewsArticleItem[]>([]);
  const [loadedArticle, setLoadedArticle] = useState<NewsArticleItem | null>(null);
  const [listLoading, setListLoading] = useState(true);
  const [listError, setListError] = useState('');
  const [detailError, setDetailError] = useState('');
  const [retry, setRetry] = useState(0);
  const [copiedLink, setCopiedLink] = useState<boolean>(false);

  // Server-driven publishing context (never inferred from activeRole alone)
  const [publishingContext, setPublishingContext] = useState<NewsPublishingContext | null>(null);
  const [myArticles, setMyArticles] = useState<NewsArticleItem[]>([]);
  const [myArticlesLoading, setMyArticlesLoading] = useState(false);

  const [draft, setDraft] = useState<VenueDraft | null>(null);
  const [showComposer, setShowComposer] = useState(false);
  const [showMyPanel, setShowMyPanel] = useState(false);
  const [editingArticle, setEditingArticle] = useState<NewsArticleItem | null>(null);
  const [publishing, setPublishing] = useState(false);
  const [publishError, setPublishError] = useState('');
  const [cancellingSlug, setCancellingSlug] = useState<string | null>(null);
  const [actionNotice, setActionNotice] = useState('');

  // Periodic minute tick so UPCOMING -> ONGOING -> ENDED badges stay fresh
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 60_000);
    return () => window.clearInterval(id);
  }, []);

  // Load public news + events list
  useEffect(() => {
    const controller = new AbortController();
    setListLoading(true);
    setListError('');
    marketplaceApi
      .listNews(controller.signal)
      .then((result) => {
        if (!controller.signal.aborted) setArticles(result);
      })
      .catch(() => {
        if (!controller.signal.aborted) setListError(t('news.listError'));
      })
      .finally(() => {
        if (!controller.signal.aborted) setListLoading(false);
      });
    return () => controller.abort();
  }, [retry, currentLang, t]);

  // Load operator publishing permissions from server context
  const sessionUserId = session?.userId ?? null;
  const sessionToken = session?.accessToken ?? null;
  useEffect(() => {
    setPublishingContext(null);
    setMyArticles([]);
    setShowComposer(false);
    setShowMyPanel(false);
    setEditingArticle(null);
    setPublishError('');
    setActionNotice('');
    if (!sessionUserId || !sessionToken) {
      return;
    }
    const controller = new AbortController();
    newsEventsApi
      .publishingContext(controller.signal)
      .then((ctx) => {
        if (!controller.signal.aborted) {
          setPublishingContext(ctx);
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setPublishingContext(null);
        }
      });
    return () => controller.abort();
  }, [sessionUserId, sessionToken]);

  const isAuthenticated = Boolean(sessionUserId && sessionToken);
  const canPublishEditorial = Boolean(publishingContext?.canPublishEditorial);
  const authorizedVenueIds = useMemo(
    () => new Set((publishingContext?.venues ?? []).map((v) => v.tenantId)),
    [publishingContext]
  );
  const authorizedVenueCount = authorizedVenueIds.size;
  const canPublishAny = canPublishEditorial || authorizedVenueCount > 0;

  // Load authenticated author's own published items even when venues are suspended
  useEffect(() => {
    if (!sessionUserId || !sessionToken) {
      setMyArticles([]);
      setMyArticlesLoading(false);
      return;
    }
    const controller = new AbortController();
    setMyArticlesLoading(true);
    newsEventsApi
      .listMine(controller.signal)
      .then((mine) => {
        if (!controller.signal.aborted) setMyArticles(mine);
      })
      .catch(() => {
        if (!controller.signal.aborted) setMyArticles([]);
      })
      .finally(() => {
        if (!controller.signal.aborted) setMyArticlesLoading(false);
      });
    return () => controller.abort();
  }, [sessionUserId, sessionToken, currentLang]);

  useEffect(() => {
    const sync = () => setSlug(readArticleSlug());
    window.addEventListener('hashchange', sync);
    window.addEventListener('popstate', sync);
    return () => {
      window.removeEventListener('hashchange', sync);
      window.removeEventListener('popstate', sync);
    };
  }, []);

  const listedArticle = useMemo(
    () => articles.find((article) => article.slug === slug),
    [articles, slug]
  );

  useEffect(() => {
    setDetailError('');
    if (!slug || listedArticle) return;
    const controller = new AbortController();
    marketplaceApi
      .getNewsArticle(slug, controller.signal)
      .then((article) => {
        if (!controller.signal.aborted) setLoadedArticle(article);
      })
      .catch((error) => {
        if (!controller.signal.aborted) {
          setDetailError(error instanceof Error ? error.message : t('news.detailError'));
        }
      });
    return () => controller.abort();
  }, [slug, listedArticle, retry, currentLang, t]);

  const myArticleSlugs = useMemo(
    () => new Set(myArticles.map((item) => item.slug)),
    [myArticles]
  );

  const canShowMyPosts = isAuthenticated && (canPublishAny || myArticles.length > 0);

  const canEditArticle = useCallback(
    (article: NewsArticleItem) => {
      if (!isAuthenticated || !myArticleSlugs.has(article.slug)) return false;
      if (article.event) {
        return authorizedVenueIds.has(article.event.tenantId);
      }
      return canPublishEditorial;
    },
    [isAuthenticated, myArticleSlugs, authorizedVenueIds, canPublishEditorial]
  );

  const hasAnyEvents = useMemo(
    () => articles.some((a) => Boolean(a.event)),
    [articles]
  );

  const showStatusFilters =
    (selectedCategory === 'ALL' && hasAnyEvents) || selectedCategory === 'MATCH' || selectedCategory === 'TOURNAMENT';

  const filteredArticles = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return articles.filter((a) => {
      const matchCat = selectedCategory === 'ALL' || a.category === selectedCategory;
      if (!matchCat) return false;

      if (statusFilter !== 'ALL') {
        if (!a.event) return false;
        if (deriveEventTemporalStatus(a.event, nowMs) !== statusFilter) return false;
      }

      if (!q) return true;
      const haystack = [
        a.title,
        a.sapo,
        a.authorName,
        a.categoryLabel,
        a.event?.sportName ?? '',
        a.event?.venueName ?? '',
        a.event?.organizerName ?? '',
        a.event?.teamA ?? '',
        a.event?.teamB ?? '',
        a.event?.format ?? '',
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [articles, selectedCategory, statusFilter, searchQuery, nowMs]);

  const feedPlan = useMemo(
    () => buildNewsFeedPlan(filteredArticles, nowMs),
    [filteredArticles, nowMs]
  );

  const activeArticle = listedArticle ?? (loadedArticle?.slug === slug ? loadedArticle : null);

  const openArticle = useCallback((article: NewsArticleItem) => {
    window.location.hash = article.slug;
    setSlug(article.slug);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const closeArticle = useCallback(() => {
    const { pathname, search } = window.location;
    window.history.pushState(null, '', pathname + search);
    setSlug('');
    window.scrollTo({ top: 0 });
  }, []);

  const handleCopyShareLink = async (articleSlug: string) => {
    const url = `${window.location.origin}/news#${encodeURIComponent(articleSlug)}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopiedLink(true);
      window.setTimeout(() => setCopiedLink(false), 1800);
    } catch {
      setCopiedLink(false);
    }
  };

  const upsertArticleInState = useCallback((updated: NewsArticleItem) => {
    setArticles((previous) => [
      updated,
      ...previous.filter((item) => item.id !== updated.id && item.slug !== updated.slug),
    ]);
    setMyArticles((previous) => [
      updated,
      ...previous.filter((item) => item.id !== updated.id && item.slug !== updated.slug),
    ]);
    setLoadedArticle((prev) => (prev && prev.slug === updated.slug ? updated : prev));
  }, []);

  const handleSubmitComposer = async (
    payload: PublishNewsArticle,
    editingSlug: string | null
  ) => {
    if (!canPublishAny || publishing) return;
    setPublishing(true);
    setPublishError('');
    setActionNotice('');
    try {
      const saved = editingSlug
        ? await newsEventsApi.update(editingSlug, payload)
        : await marketplaceApi.publishNewsArticle(payload);
      upsertArticleInState(saved);
      setShowComposer(false);
      setEditingArticle(null);
      setActionNotice(
        editingSlug
          ? t('news.events.composer.updateSuccess')
          : t('news.events.composer.publishSuccess')
      );
      openArticle(saved);
    } catch (error) {
      setPublishError(error instanceof Error ? error.message : t('news.publishError'));
    } finally {
      setPublishing(false);
    }
  };

  const handleStartEdit = (article: NewsArticleItem) => {
    if (!canEditArticle(article)) return;
    setEditingArticle(article);
    setPublishError('');
    setShowMyPanel(false);
    setShowComposer(true);
    if (slug) {
      closeArticle();
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleCancelEvent = async (article: NewsArticleItem) => {
    if (!article.event || article.event.status === 'CANCELLED') return;
    setCancellingSlug(article.slug);
    setPublishError('');
    setActionNotice('');
    try {
      const updated = await newsEventsApi.cancel(article.slug);
      upsertArticleInState(updated);
      setActionNotice(t('news.events.composer.cancelEventSuccess'));
    } catch (error) {
      setPublishError(error instanceof Error ? error.message : t('news.publishError'));
    } finally {
      setCancellingSlug(null);
    }
  };

  const resetFilters = () => {
    setSelectedCategory('ALL');
    setStatusFilter('ALL');
    setSearchQuery('');
  };

  const publishCtaLabel = useMemo(() => {
    if (showComposer) return t('news.closeComposer');
    if (canPublishEditorial && authorizedVenueCount > 0) return t('news.newContentBtn');
    if (authorizedVenueCount > 0) return t('news.newEventBtn');
    return t('news.newArticleBtn');
  }, [showComposer, canPublishEditorial, authorizedVenueCount, t]);

  // Deep-link loading / error state
  if (slug && !activeArticle) {
    return (
      <div className="ap-news-shell mx-auto max-w-[1160px] px-4 pb-20 pt-24 sm:px-8 sm:pt-28">
        <ActionButton variant="outline" onClick={closeArticle}>
          {t('news.backToNews')}
        </ActionButton>
        <p className="mt-4 text-sm text-neutral-700" role={detailError ? 'alert' : 'status'}>
          {detailError || t('news.loadingArticle')}
        </p>
        {detailError && (
          <button
            type="button"
            className="ap-news-focus mt-3 cursor-pointer text-sm font-semibold text-[#16422C] underline"
            onClick={() => setRetry((value) => value + 1)}
          >
            {t('news.retry')}
          </button>
        )}
      </div>
    );
  }

  // Detail View (Editorial + Event Poster / Fact Sheet)
  if (activeArticle) {
    const related = articles.filter((a) => a.id !== activeArticle.id).slice(0, 3);
    const canManageOwned = isAuthenticated && myArticleSlugs.has(activeArticle.slug);
    const canEditActive = canEditArticle(activeArticle);
    return (
      <NewsArticleDetailView
        key={activeArticle.slug}
        article={activeArticle}
        related={related}
        lang={currentLang}
        nowMs={nowMs}
        copiedLink={copiedLink}
        canEdit={canManageOwned}
        cancelling={cancellingSlug === activeArticle.slug}
        actionNotice={actionNotice}
        actionError={publishError}
        onNavigate={onNavigate}
        onClose={closeArticle}
        onOpenArticle={openArticle}
        onCopyShareLink={handleCopyShareLink}
        onEditArticle={canEditActive ? handleStartEdit : undefined}
        onCancelEvent={canManageOwned ? handleCancelEvent : undefined}
      />
    );
  }

  return (
    <section className="ap-news-shell bg-[#FAFBF9] pt-24 pb-20 sm:pt-28">
      <div className="mx-auto max-w-[1400px] px-4 sm:px-8">
        {/* Editorial Masthead */}
        <ScrollReveal className="border-b-2 border-[#0F172A] pb-6">
          <div className="flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
            <div>
              <div className="text-[11px] font-bold uppercase tracking-[0.16em] text-[#16422C]">
                {t('news.mastheadEyebrow')}
              </div>
              <h1 className="mt-2 text-3xl font-semibold leading-[1.08] tracking-[-0.03em] text-[#0F172A] sm:text-[44px]">
                {t('news.mastheadHeading')}
              </h1>
              <p className="mt-2 max-w-2xl text-sm text-neutral-600 sm:text-[15px]">
                {t('news.mastheadSub')}
              </p>
            </div>

            {(canShowMyPosts || canPublishAny) && (
              <div className="flex flex-wrap items-center gap-2.5">
                {canShowMyPosts && (
                  <ActionButton
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      setPublishError('');
                      setShowMyPanel((v) => !v);
                      setShowComposer(false);
                    }}
                  >
                    <span className="inline-flex items-center gap-1.5">
                      <FolderKanban className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>{t('news.myPostsBtn', { count: myArticles.length })}</span>
                    </span>
                  </ActionButton>
                )}
                {canPublishAny && (
                  <ActionButton
                    variant="forest"
                    size="sm"
                    onClick={() => {
                      setEditingArticle(null);
                      setPublishError('');
                      setShowMyPanel(false);
                      setDraft(null);
                      setShowComposer((v) => !v);
                    }}
                  >
                    <span className="inline-flex items-center gap-1.5">
                      {!showComposer && <Plus className="h-3.5 w-3.5" aria-hidden="true" />}
                      <span>{publishCtaLabel}</span>
                    </span>
                  </ActionButton>
                )}
              </div>
            )}
          </div>
        </ScrollReveal>

        {/* Action Feedback Banner */}
        {actionNotice && (
          <div
            role="status"
            className="mt-4 flex items-center justify-between gap-3 rounded-2xl border border-[#16422C]/25 bg-[#F4F8F4] px-4 py-3 text-xs font-semibold text-[#16422C]"
          >
            <span>{actionNotice}</span>
            <button
              type="button"
              onClick={() => setActionNotice('')}
              aria-label={t('news.closeComposer')}
              className="ap-news-focus cursor-pointer rounded-full p-1 hover:bg-[#16422C]/10"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        )}

        {/* Collapsible My Published Panel */}
        <AnimatePresence>
          {canShowMyPosts && showMyPanel && (
            <motion.div
              initial={prefersReduced ? false : { opacity: 0, y: -8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={prefersReduced ? undefined : { opacity: 0, y: -8 }}
              transition={{ duration: 0.22, ease: EXPO_EASE }}
            >
              <MyPublishedNewsPanel
                articles={myArticles}
                loading={myArticlesLoading}
                lang={currentLang}
                cancellingSlug={cancellingSlug}
                actionError={publishError}
                canEditItem={canEditArticle}
                onOpen={openArticle}
                onEdit={handleStartEdit}
                onCancelEvent={handleCancelEvent}
                onClose={() => {
                  setPublishError('');
                  setShowMyPanel(false);
                }}
              />
            </motion.div>
          )}
        </AnimatePresence>

        {/* Collapsible Operator Composer (Create / Edit + Live Preview) */}
        <AnimatePresence>
          {canPublishAny && showComposer && publishingContext && (
            <motion.div
              initial={prefersReduced ? false : { opacity: 0, y: -8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={prefersReduced ? undefined : { opacity: 0, y: -8 }}
              transition={{ duration: 0.25, ease: EXPO_EASE }}
            >
              <NewsEventComposer
                draft={editingArticle ? null : draft}
                context={publishingContext}
                authorName={session?.fullName || session?.username || 'ArenaPulse'}
                lang={currentLang}
                editingArticle={editingArticle}
                submitting={publishing}
                serverError={publishError}
                onSubmit={handleSubmitComposer}
                onCancel={() => {
                  setShowComposer(false);
                  setEditingArticle(null);
                  setPublishError('');
                }}
              />
            </motion.div>
          )}
        </AnimatePresence>

        {/* Filter & Search Bar */}
        <div className="mt-6 space-y-3">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div
              role="group"
              aria-label={t('news.catLabel')}
              className="no-scrollbar flex max-w-full flex-nowrap gap-2 overflow-x-auto py-1 sm:flex-wrap sm:gap-1.5"
            >
              {ALL_NEWS_CATEGORIES.map((cat) => {
                const active = selectedCategory === cat;
                return (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => {
                      setSelectedCategory(cat);
                      if (cat !== 'ALL' && cat !== 'MATCH' && cat !== 'TOURNAMENT') {
                        setStatusFilter('ALL');
                      }
                    }}
                    aria-pressed={active}
                    className="ap-news-focus relative min-h-11 shrink-0 cursor-pointer whitespace-nowrap rounded-full px-4 py-2 text-xs font-semibold transition-colors sm:min-h-0 sm:py-1.5"
                  >
                    {active ? (
                      prefersReduced ? (
                        <span className="absolute inset-0 rounded-full bg-[#0F172A]" />
                      ) : (
                        <motion.span
                          layoutId="news-cat-pill"
                          transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                          className="absolute inset-0 rounded-full bg-[#0F172A]"
                        />
                      )
                    ) : (
                      <span className="absolute inset-0 rounded-full border border-neutral-200 bg-white" />
                    )}
                    <span
                      className={`relative z-10 ${
                        active ? 'text-white' : 'text-neutral-600 hover:text-[#0F172A]'
                      }`}
                    >
                      {t(`news.categories.${cat}`)}
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="relative w-full shrink-0 lg:w-72">
              <Search
                className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-neutral-400"
                aria-hidden="true"
              />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={t('news.searchPlaceholder')}
                aria-label={t('news.searchPlaceholder')}
                className="ap-news-focus min-h-11 w-full rounded-full border border-neutral-200 bg-white py-2 pl-10 pr-4 text-xs text-[#0F172A] focus:border-[#16422C] focus:outline-none"
              />
            </div>
          </div>

          {/* Dynamic Event Status Filter Chips */}
          {showStatusFilters && (
            <div
              role="group"
              aria-label={t('news.events.statusFilterLabel')}
              className="flex flex-wrap items-center gap-1.5 text-xs"
            >
              <span className="inline-flex items-center gap-1 pr-1 text-[11px] font-semibold text-neutral-500">
                <CalendarDays className="h-3.5 w-3.5 text-[#16422C]" aria-hidden="true" />
                <span>{t('news.events.statusFilterLabel')}:</span>
              </span>
              {EVENT_STATUS_FILTERS.map((st) => {
                const active = statusFilter === st;
                return (
                  <button
                    key={st}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setStatusFilter(st)}
                    className={`ap-news-focus min-h-9 cursor-pointer rounded-full border px-3 py-1 text-[11px] font-semibold transition sm:min-h-0 ${
                      active
                        ? 'border-[#16422C] bg-[#16422C] text-[#E7F7D4]'
                        : 'border-neutral-200 bg-white text-neutral-600 hover:border-[#16422C]/40 hover:text-[#0F172A]'
                    }`}
                  >
                    {t(`news.events.statuses.${st}`)}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Loading & Error States */}
        {listLoading && articles.length === 0 && (
          <div role="status" aria-label={t('news.loadingList')} className="mt-8 space-y-6">
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
              <div className="h-[380px] animate-pulse rounded-[28px] bg-neutral-200/70 lg:col-span-8" />
              <div className="h-[380px] animate-pulse rounded-[28px] bg-neutral-200/70 lg:col-span-4" />
            </div>
            <div className="grid grid-cols-1 gap-6 md:grid-cols-3">
              {[0, 1, 2].map((idx) => (
                <div key={idx} className="h-64 animate-pulse rounded-[24px] bg-neutral-200/60" />
              ))}
            </div>
          </div>
        )}

        {listError && (
          <div
            role="alert"
            className="mt-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-rose-200 bg-rose-50 px-5 py-4 text-xs text-rose-900"
          >
            <span className="font-semibold">{listError}</span>
            <ActionButton
              variant="outline"
              size="sm"
              onClick={() => setRetry((value) => value + 1)}
            >
              {t('news.retry')}
            </ActionButton>
          </div>
        )}

        {!listLoading && !listError && selectedCategory === 'ALL' && statusFilter === 'ALL' && !searchQuery.trim() && !showComposer && (
          <VenueNewsBoard articles={articles} nowMs={nowMs} lang={currentLang} onOpen={openArticle}
            onBrowse={setSelectedCategory}
            onCreate={authorizedVenueCount > 0 ? (kind) => {
              setEditingArticle(null);
              setDraft(kind);
              setShowMyPanel(false);
              setPublishError('');
              setShowComposer(true);
              window.scrollTo({ top: 0 });
            } : undefined} />
        )}

        {/* Empty State */}
        {!listLoading && !listError && filteredArticles.length === 0 && (
          <div className="mt-10 rounded-[28px] border border-dashed border-neutral-300 bg-white px-6 py-14 text-center">
            <h2 className="text-lg font-semibold text-[#0F172A]">{t('news.emptyTitle')}</h2>
            <p className="mx-auto mt-1.5 max-w-md text-xs text-neutral-500">
              {t('news.emptyDesc')}
            </p>
            {(selectedCategory !== 'ALL' || statusFilter !== 'ALL' || searchQuery.trim()) && (
              <div className="mt-5">
                <ActionButton variant="forest" size="sm" onClick={resetFilters}>
                  {t('news.clearFiltersBtn')}
                </ActionButton>
              </div>
            )}
          </div>
        )}

        {/* Band 1: Cinematic Hero Stage + Chronological Event Schedule Rail */}
        {feedPlan.hero && (
          <div className="mt-8 grid grid-cols-1 gap-7 lg:grid-cols-12">
            <div className="lg:col-span-8">
              <NewsHeroStage
                article={feedPlan.hero}
                onOpen={openArticle}
                lang={currentLang}
                nowMs={nowMs}
              />
            </div>

            <div className="lg:col-span-4">
              <EventScheduleRail
                events={feedPlan.hero.event ? feedPlan.scheduleRailEvents : []}
                fallbackArticles={articles.filter((item) => !item.event)}
                onOpen={openArticle}
                onNavigate={onNavigate}
                lang={currentLang}
                nowMs={nowMs}
              />
            </div>
          </div>
        )}

        {/* Band 2: Asymmetric Feature Mosaic (layout-matched cards) */}
        {feedPlan.mosaicItems.length > 0 && (
          <div className="mt-12">
            <div className="mb-4 flex items-center justify-between gap-2">
              <h2 className="text-xs font-bold uppercase tracking-[0.12em] text-[#16422C]">
                {t('news.mosaicHeading')}
              </h2>
              <span className="text-[11px] text-neutral-400">
                {t('news.events.timezoneNote')}
              </span>
            </div>

            <div
              className={
                feedPlan.mosaicItems.length === 2
                  ? 'grid grid-cols-1 gap-6 lg:grid-cols-12'
                  : 'grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3'
              }
            >
              {feedPlan.mosaicItems.map((article, idx) => {
                const spanClass =
                  feedPlan.mosaicItems.length === 2
                    ? idx === 0
                      ? 'lg:col-span-7'
                      : 'lg:col-span-5'
                    : '';
                return (
                  <div key={article.id} className={spanClass}>
                    <DynamicNewsCard
                      article={article}
                      onOpen={openArticle}
                      lang={currentLang}
                      nowMs={nowMs}
                      featuredSpan={feedPlan.mosaicItems.length === 2 && idx === 0}
                    />
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Band 3: Remaining Stories & Events Grid */}
        {feedPlan.remainingItems.length > 0 && (
          <div className="mt-12">
            <div className="mb-4 border-t border-neutral-200 pt-6">
              <h2 className="text-xs font-bold uppercase tracking-[0.12em] text-neutral-600">
                {t('news.archiveHeading')}
              </h2>
            </div>

            <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
              {feedPlan.remainingItems.map((article) => (
                <DynamicNewsCard
                  key={article.id}
                  article={article}
                  onOpen={openArticle}
                  lang={currentLang}
                  nowMs={nowMs}
                />
              ))}
            </div>
          </div>
        )}
      </div>
    </section>
  );
};
