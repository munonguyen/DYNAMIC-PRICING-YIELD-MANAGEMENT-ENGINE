import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { ChevronDown, LayoutGrid, FolderKanban, Plus, Search, X } from 'lucide-react';
import type {
  AppPageId,
  AuthSession,
  NewsArticleItem,
  NewsCategory,
  NewsPublishingContext,
  PublishNewsArticle,
  RoleCode,
} from '@shared/types/marketplace';
import { EXPO_EASE } from '@shared/components/ui/motionPrimitives';
import { ActionButton } from '@shared/components/ui/FairwayControls';
import { marketplaceApi } from '@shared/api/marketplaceApi';
import { newsEventsApi } from '@shared/api/newsEventsApi';
import '../components/news/newsEditorial.css';
import {
  ALL_NEWS_CATEGORIES,
  deriveEventTemporalStatus,
  type EventStatusFilter,
} from '../components/news/newsEventHelpers';
import { VenueDesk, Fixtures } from '../components/news/VenueDesk';
import { DemoBanner } from '../components/news/NewsDemo';
import { previewStories } from '../components/news/newsPreview';
import { SportsFrontPage, SportsStory, ScoresTicker } from '../components/news/SportsFrontPage';
import { frontPage, searchKey, sportKey, sportOptions, sportsFeed, vnDateKey } from '../components/news/sportsDesk';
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
  managementOnly?: boolean;
  managementTenantId?: string | null;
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
  activeRole,
  session,
  onNavigate,
  managementOnly = false,
  managementTenantId,
}) => {
  const { t, i18n } = useTranslation();
  const prefersReduced = useReducedMotion();
  const currentLang = i18n.resolvedLanguage || i18n.language || 'vi';

  const preview = new URLSearchParams(window.location.search).get('demo') === '1';
  const [selectedCategory, setSelectedCategory] = useState<NewsCategory | 'ALL'>('ALL');
  const [statusFilter, setStatusFilter] = useState<EventStatusFilter>('ALL');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [sport, setSport] = useState('');
  const [section, setSection] = useState<'home' | VenueDraft>('home');
  const [allSports, setAllSports] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const searchField = React.useRef<HTMLInputElement>(null);
  const [slug, setSlug] = useState(() => managementOnly ? '' : readArticleSlug());

  const [publicArticles, setArticles] = useState<NewsArticleItem[]>([]);
  const [loadedArticle, setLoadedArticle] = useState<NewsArticleItem | null>(null);
  const [listLoading, setListLoading] = useState(!preview);
  const [listError, setListError] = useState('');
  const [detailError, setDetailError] = useState('');
  const [retry, setRetry] = useState(0);
  const [copiedLink, setCopiedLink] = useState<boolean>(false);

  // Server-driven publishing context (never inferred from activeRole alone)
  const [publishingContext, setPublishingContext] = useState<NewsPublishingContext | null>(null);
  const [myArticles, setMyArticles] = useState<NewsArticleItem[]>([]);
  const [myArticlesLoading, setMyArticlesLoading] = useState(false);
  const [myArticlesError, setMyArticlesError] = useState(false);
  const [publishingContextError, setPublishingContextError] = useState(false);
  const [operatorRetry, setOperatorRetry] = useState(0);
  const [managementSection, setManagementSection] = useState<'overview' | 'posts' | 'tournaments'>('overview');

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

  const previewDay = preview ? vnDateKey(nowMs) : '';
  const articles = useMemo(() => previewDay ? previewStories(Date.now(), currentLang) : publicArticles,
    [previewDay, currentLang, publicArticles]);

  // Keep the demo isolated from both public event requests and operator actions.
  useEffect(() => {
    if (preview) {
      setListLoading(false);
      return;
    }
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
  }, [preview, retry, currentLang, t]);

  // Keep the public scoreboard current without closing a draft or losing the last good feed.
  useEffect(() => {
    if (preview || slug || listLoading || listError || showComposer || showMyPanel || cancellingSlug) return;
    const controller = new AbortController();
    let pending = false;
    const refresh = async () => {
      if (pending || document.hidden) return;
      setNowMs(Date.now());
      pending = true;
      try {
        const news = await marketplaceApi.listNews(controller.signal);
        if (!controller.signal.aborted) setArticles(news);
      } catch {
        // Keep current stories available during brief network outages.
      } finally { pending = false; }
    };
    const timer = window.setInterval(refresh, 60_000);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      controller.abort();
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [preview, slug, listLoading, listError, showComposer, showMyPanel, cancellingSlug, currentLang]);

  // Load operator publishing permissions from server context
  const sessionUserId = preview ? null : session?.userId ?? null;
  const sessionToken = preview ? null : session?.accessToken ?? null;
  useEffect(() => {
    setPublishingContextError(false);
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
          setPublishingContext(managementTenantId ? { ...ctx, venues: ctx.venues.filter(venue => venue.tenantId === managementTenantId) } : ctx);
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setPublishingContext(null);
          setPublishingContextError(true);
        }
      });
    return () => controller.abort();
  }, [sessionUserId, sessionToken, operatorRetry, managementTenantId]);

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
      setMyArticlesError(false);
      return;
    }
    const controller = new AbortController();
    setMyArticlesLoading(true);
    setMyArticlesError(false);
    (activeRole === 'MANAGER' ? newsEventsApi.listManaged(controller.signal) : newsEventsApi.listMine(controller.signal))
      .then((mine) => {
        if (!controller.signal.aborted) setMyArticles(managementTenantId ? mine.filter(item => item.event?.tenantId === managementTenantId) : mine);
      })
      .catch(() => {
        if (!controller.signal.aborted) setMyArticlesError(true);
      })
      .finally(() => {
        if (!controller.signal.aborted) setMyArticlesLoading(false);
      });
    return () => controller.abort();
  }, [sessionUserId, sessionToken, currentLang, activeRole, operatorRetry, managementTenantId]);

  useEffect(() => {
    if (managementOnly) return;
    const sync = () => setSlug(readArticleSlug());
    window.addEventListener('hashchange', sync);
    window.addEventListener('popstate', sync);
    return () => {
      window.removeEventListener('hashchange', sync);
      window.removeEventListener('popstate', sync);
    };
  }, [managementOnly]);

  const listedArticle = useMemo(
    () => articles.find((article) => article.slug === slug),
    [articles, slug]
  );

  useEffect(() => {
    setDetailError('');
    if (!slug || listedArticle) return;
    if (preview) { setDetailError(t('news.detailError')); return; }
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
  }, [preview, slug, listedArticle, retry, currentLang, t]);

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

  const options = useMemo(() => sportOptions(articles, currentLang), [articles, currentLang]);
  const selectedSport = options.get(sport) ?? '';
  const stories = useMemo(() => sport ? articles.filter(a => a.event && sportKey(a.event.sportName) === sport) : articles, [articles, sport]);
  const { today: ticker, cups: openCups } = useMemo(() => sportsFeed(stories, nowMs, preview), [stories, nowMs, preview]);
  const showStatusFilters = selectedCategory === 'MATCH' || selectedCategory === 'TOURNAMENT';

  const filteredArticles = useMemo(() => {
    const q = searchKey(searchQuery);
    return stories.filter((a) => {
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
        (a.event && options.get(sportKey(a.event.sportName))) ?? '',
        a.event?.venueName ?? '', a.event?.courtName ?? '', a.event?.venueAddress ?? '',
        a.event?.organizerName ?? '',
        a.event?.teamA ?? '',
        a.event?.teamB ?? '',
        a.event?.format ?? '',
      ]
        .join(' ')
        .toLowerCase();
      return searchKey(haystack).includes(q);
    });
  }, [stories, options, selectedCategory, statusFilter, searchQuery, nowMs]);

  const { results, cups, fixtures } = useMemo(() => sportsFeed(filteredArticles, nowMs, preview), [filteredArticles, nowMs, preview]);
  const visible = section === 'result' ? results : section === 'registration' ? cups : filteredArticles;
  const { lead, side, more } = useMemo(() => frontPage(visible, nowMs, preview), [visible, nowMs, preview]);
  const showBoard = selectedCategory === 'ALL' && statusFilter === 'ALL';

  const activeArticle = listedArticle ?? (loadedArticle?.slug === slug ? loadedArticle : null);

  const openArticle = useCallback((article: NewsArticleItem) => {
    if (!managementOnly) window.location.hash = article.slug;
    setSlug(article.slug);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, [managementOnly]);

  const closeArticle = useCallback(() => {
    const { pathname, search } = window.location;
    if (!managementOnly) window.history.pushState(null, '', pathname + search);
    setSlug('');
    window.scrollTo({ top: 0 });
  }, [managementOnly]);

  const handleCopyShareLink = async (articleSlug: string) => {
    const url = `${window.location.origin}/news${preview ? '?demo=1' : ''}#${encodeURIComponent(articleSlug)}`;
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
      setNowMs(Date.now());
      resetFilters();
      setShowComposer(false);
      setEditingArticle(null);
      setActionNotice(
        editingSlug
          ? t('news.events.composer.updateSuccess')
          : t('news.events.composer.publishSuccess')
      );
      if (managementOnly) { setManagementSection('posts'); setShowMyPanel(true); }
      else openArticle(saved);
    } catch (error) {
      setPublishError(error instanceof Error ? error.message : t('news.publishError'));
    } finally {
      setPublishing(false);
    }
  };

  const handleStartEdit = (article: NewsArticleItem) => {
    if (!canEditArticle(article)) return;
    setManagementSection('posts');
    setEditingArticle(articles.find(a => a.slug === article.slug) ?? article);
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
    setSport('');
    setSection('home');
    setSelectedCategory('ALL');
    setStatusFilter('ALL');
    setSearchQuery('');
  };

  const startPost = (kind: VenueDraft) => {
    setEditingArticle(null);
    setDraft(kind);
    setShowMyPanel(false);
    setPublishError('');
    setShowComposer(true);
    setManagementSection('posts');
    window.scrollTo({ top: 0 });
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
        preview={preview}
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

  if (managementOnly) {
    const eventPosts = myArticles.filter((item) => !!item.event);
    const tournamentPosts = eventPosts.filter((item) => item.category === 'TOURNAMENT');
    const upcomingPosts = eventPosts.filter((item) => item.event && deriveEventTemporalStatus(item.event, nowMs) === 'UPCOMING');
    const registeredPlayers = tournamentPosts.reduce((sum, item) => sum + (item.event?.registered ?? 0), 0);
    const postButton = (kind: VenueDraft) => <button key={kind} type="button" onClick={() => startPost(kind)} className="rounded-xl border border-[#16422C]/20 bg-white px-3 py-2.5 text-sm font-semibold text-[#16422C] hover:bg-[#F4F8F4]">{t('news.' + (kind === 'fixture' ? 'cup.post' : kind === 'notice' ? 'cup.postNotice' : kind === 'result' ? 'board.postScore' : 'board.postCup'))}</button>;
    return (
      <section className="venue-admin min-h-[70vh] rounded-3xl bg-[#F7F9F8] p-4 sm:p-6">
        <header className="mb-5 rounded-2xl bg-gradient-to-br from-[#0B2218] to-[#16422C] p-5 text-white sm:p-7">
          <button type="button" onClick={() => onNavigate('news')} className="float-right rounded-lg border border-white/25 px-3 py-2 text-xs font-semibold hover:bg-white/10">{t('header.newsEvents.publicPage')}</button><span className="text-xs font-bold uppercase tracking-[.12em] text-[#D4ECA9]">{t('header.newsEvents.eyebrow')}</span>
          <h1 className="mt-2 text-2xl font-extrabold sm:text-3xl">{t('header.newsEvents.title')}</h1>
          <p className="mt-2 max-w-3xl text-sm text-emerald-50/85">{t('header.newsEvents.description')}</p>
        </header>
        {publishingContextError && <div role="alert" className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-900"><span>{t('header.newsEvents.contextError')}</span><button type="button" onClick={() => setOperatorRetry(value => value + 1)} className="rounded-lg bg-white px-3 py-2 font-semibold">{t('news.retry')}</button></div>}
        {publishingContext && authorizedVenueCount === 0 && <p role="alert" className="mb-4 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-950">{t('header.newsEvents.noVenue')}</p>}
        {!publishingContext && !publishingContextError && <p role="status" className="mb-4 rounded-xl bg-white p-4 text-sm">{t('news.loadingList')}</p>}
        {canPublishAny && <>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            {[[t('header.newsEvents.metricPosts'), eventPosts.length], [t('header.newsEvents.metricUpcoming'), upcomingPosts.length], [t('header.newsEvents.metricEntries'), registeredPlayers]].map(([label, value]) => <div key={String(label)} className="rounded-2xl border border-neutral-200 bg-white p-4 shadow-xs"><span className="text-xs text-neutral-600">{label}</span><strong className="mt-1 block text-2xl text-[#16422C]">{value}</strong></div>)}
          </div>
          <nav aria-label={t('header.newsEvents.tabs')} className="my-5 grid grid-cols-3 gap-1 sm:flex sm:flex-wrap sm:gap-2 rounded-2xl border border-neutral-200 bg-white p-2">
            {(['overview','posts','tournaments'] as const).map(tab => <button key={tab} type="button" aria-pressed={managementSection===tab} onClick={() => { setManagementSection(tab); setShowComposer(false); setShowMyPanel(false); setEditingArticle(null); setPublishError(''); }} className={managementSection===tab ? 'rounded-xl bg-[#16422C] px-2 py-3 sm:px-4 text-sm font-bold text-white' : 'rounded-xl px-2 py-3 sm:px-4 text-sm font-bold text-neutral-700 hover:bg-[#F4F8F4]'}>{t('header.newsEvents.tab.'+tab)}</button>)}
          </nav>
          {managementSection === 'overview' && <div className="grid gap-4 lg:grid-cols-2">
            <section className="rounded-2xl border border-neutral-200 bg-white p-5"><h2 className="font-bold text-[#16422C]">{t('header.newsEvents.quickPublish')}</h2><p className="mt-1 text-sm text-neutral-600">{t('header.newsEvents.quickPublishHint')}</p><div className="mt-4 grid grid-cols-2 gap-2">{(['fixture','notice','result','registration'] as const).map(postButton)}</div></section>
            <section className="rounded-2xl border border-neutral-200 bg-white p-5"><h2 className="font-bold text-[#16422C]">{t('header.newsEvents.latest')}</h2>{myArticlesLoading ? <p role="status" className="mt-3 text-sm">{t('news.events.manage.loading')}</p> : myArticlesError ? <div role="alert" className="mt-3 flex items-center justify-between gap-2 text-sm"><span>{t('header.newsEvents.listError')}</span><button type="button" onClick={() => setOperatorRetry(value => value + 1)} className="font-bold text-[#16422C]">{t('news.retry')}</button></div> : eventPosts.slice(0,5).map(item => <button key={item.slug} type="button" onClick={() => openArticle(item)} className="mt-3 block w-full rounded-lg border border-neutral-100 p-3 text-left hover:bg-[#F7F9F8]"><b>{item.title}</b><span className="mt-1 block text-xs text-neutral-600">{item.event?.venueName} · {item.authorName} · {t('news.events.statuses.'+deriveEventTemporalStatus(item.event!,nowMs))}</span></button>)}</section>
          </div>}
          {managementSection === 'posts' && <div className="space-y-4">
            <div className="flex flex-wrap gap-2">{(['fixture','notice','result','registration'] as const).map(postButton)}<button type="button" onClick={() => { setShowMyPanel(true); setShowComposer(false); }} className="rounded-xl border px-3 py-2.5 text-sm font-semibold">{t('header.newsEvents.allPosts')}</button></div>
            {showComposer && publishingContext && <NewsEventComposer key={editingArticle?.slug ?? draft ?? 'new'} draft={editingArticle ? null : draft} sports={Array.from(options.values())} selectedSport={selectedSport} context={publishingContext} authorName={session?.fullName || session?.username || 'ArenaPulse'} lang={currentLang} editingArticle={editingArticle} submitting={publishing} serverError={publishError} onSubmit={handleSubmitComposer} onCancel={() => { setShowComposer(false); setEditingArticle(null); setPublishError(''); }} />}
            {actionNotice && <p role="status" className="rounded-xl bg-emerald-50 p-3 text-sm text-emerald-900">{actionNotice}</p>}
            {showMyPanel && <MyPublishedNewsPanel articles={myArticles} loading={myArticlesLoading} loadError={myArticlesError ? t('header.newsEvents.listError') : ''} onRetry={() => setOperatorRetry(value => value + 1)} lang={currentLang} cancellingSlug={cancellingSlug} actionError={publishError} canEditItem={canEditArticle} onOpen={openArticle} onEdit={handleStartEdit} onCancelEvent={handleCancelEvent} onClose={() => setShowMyPanel(false)} />}
            {!showComposer && !showMyPanel && <div className="rounded-2xl border border-neutral-200 bg-white p-5"><p className="text-sm text-neutral-600">{t('header.newsEvents.postsHint')}</p><div className="mt-4 grid gap-3 sm:grid-cols-2">{eventPosts.slice(0,6).map(item => <button key={item.slug} type="button" onClick={() => openArticle(item)} className="rounded-xl border border-neutral-200 p-4 text-left"><b>{item.title}</b><span className="mt-1 block text-xs text-neutral-600">{item.event?.venueName} · {item.authorName} · {t('news.events.statuses.'+deriveEventTemporalStatus(item.event!,nowMs))}</span><span className="mt-2 block text-xs font-semibold text-[#16422C]">{item.event?.registered ?? 0} {t('header.newsEvents.entries')}</span></button>)}</div>{myArticlesError && <p role="alert" className="mt-3 text-sm text-rose-700">{t('header.newsEvents.listError')} <button onClick={() => setOperatorRetry(value => value + 1)}>{t('news.retry')}</button></p>}</div>}
          </div>}
          {managementSection === 'tournaments' && <div className="rounded-2xl border border-neutral-200 bg-white p-4 sm:p-5"><h2 className="text-lg font-bold text-[#16422C]">{t('header.newsEvents.tournamentsTitle')}</h2><p className="mb-4 mt-1 text-sm text-neutral-600">{t('header.newsEvents.tournamentsHint')}</p><div className="venue-operator"><VenueDesk key={sessionUserId} lang={currentLang} now={nowMs} onOpen={openArticle} tenantId={managementTenantId} initialExpanded /></div></div>}
        </>}
      </section>
    );
  }

  return (
    <section className="ap-news-shell sports-page">
      <div className="sports-paper">
        {publishingContextError && isAuthenticated && <div role="alert" className="m-4 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm">{t('header.newsEvents.contextError')} <button className="ml-2 font-bold underline" onClick={() => setOperatorRetry(value => value + 1)}>{t('news.retry')}</button></div>}
        {!showComposer && <>
          <nav className="sports-nav" aria-label={t('news.desk.sports')}>
            <div className="sports-links" id="sports-links" data-expanded={allSports}>
              {Array.from(new Map([['', t('news.desk.all')], ...options]), ([key, label], i) => (
                <button key={key} type="button" aria-label={label} aria-pressed={sport === key}
                  data-compact={i < 2 || sport === key || (i === 2 && (!sport || sport === 'bong da'))}
                  onClick={() => {
                    setSport(key);
                    setSelectedCategory('ALL');
                    setStatusFilter('ALL');
                    setAllSports(false);
                  }}>
                  {!key && <LayoutGrid size={17} aria-hidden />}<span>{label}</span>
                </button>
              ))}
            </div>
            <button className="sports-toggle" type="button" aria-label={t('news.desk.sports')} aria-expanded={allSports}
              aria-controls="sports-links" onClick={() => setAllSports(!allSports)}><ChevronDown size={19} aria-hidden /></button>
            <button className="sports-toggle" type="button" aria-expanded={searchOpen || !!searchQuery} aria-controls="sports-search"
              aria-label={t('news.desk.toggleSearch')} onClick={() => {
                if (searchOpen || searchQuery) {
                  setSearchQuery('');
                  setSearchOpen(false);
                } else {
                  setSearchOpen(true);
                  requestAnimationFrame(() => searchField.current?.focus());
                }
              }}>
              {searchOpen || searchQuery ? <X size={19} aria-hidden /> : <Search size={18} aria-hidden />}
            </button>
            <label className="sports-search" id="sports-search" data-open={searchOpen || !!searchQuery}>
              <Search size={16} aria-hidden />
              <input ref={searchField} type="search" value={searchQuery} onChange={e => setSearchQuery(e.target.value)}
                aria-label={t('news.searchPlaceholder')} placeholder={t('news.desk.search')} />
            </label>
          </nav>
          {!listLoading && !listError && (
            <ScoresTicker key={sport} results={ticker} headlines={[...openCups, ...stories.filter(a => !a.event)]} lang={currentLang} onOpen={openArticle} />
          )}
        </>}
        {preview && <DemoBanner />}
        <div className="sports-heading">
          <h1>{selectedSport ? t('news.desk.sportPage', { sport: selectedSport }) : t('news.desk.heading')}</h1>
          {!showComposer && <div className="sports-filters" role="group" aria-label={t('news.desk.filters')}>
            {(['home', 'fixture', 'result', 'registration'] as const).map(mode => (
              <button key={mode} type="button" aria-pressed={section === mode && selectedCategory === 'ALL'} onClick={() => {
                setSection(mode);
                setSelectedCategory('ALL');
                setStatusFilter('ALL');
              }} aria-label={t(mode === 'fixture' ? 'news.cup.fixtures' : mode === 'home' ? 'news.desk.news' : mode === 'result' ? 'news.board.results' : 'news.board.registration')}>
                <span className="sports-long">{t(mode === 'fixture' ? 'news.cup.fixtures' : mode === 'home' ? 'news.desk.news' : mode === 'result' ? 'news.board.results' : 'news.board.registration')}</span>
                <span className="sports-short">{t(mode === 'fixture' ? 'news.cup.schedule' : mode === 'home' ? 'news.desk.articles' : mode === 'result' ? 'news.desk.matches' : 'news.desk.cups')}</span>
              </button>
            ))}
            <div className="sports-categories">
              <select title={t('news.desk.topics')} aria-label={t('news.catLabel')} value={selectedCategory} onChange={e => {
                const category = e.target.value as NewsCategory | 'ALL';
                setSelectedCategory(category);
                setSection('home');
                setStatusFilter('ALL');
                if (!['ALL', 'MATCH', 'TOURNAMENT'].includes(category)) setSport('');
              }}>
                {ALL_NEWS_CATEGORIES.map(cat => <option key={cat} value={cat}>{t('news.categories.' + cat)}</option>)}
              </select>
              {showStatusFilters && <select aria-label={t('news.events.statusFilterLabel')} value={statusFilter}
                onChange={e => setStatusFilter(e.target.value as EventStatusFilter)}>
                {EVENT_STATUS_FILTERS.map(st => <option key={st} value={st}>{t('news.events.statuses.' + st)}</option>)}
              </select>}
            </div>
          </div>}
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

        {authorizedVenueCount > 0 && !showComposer && <div className="venue-operator">
          <div className="venue-actions">
            <strong>{t('news.cup.news')}</strong>
            <button onClick={() => startPost('fixture')}>{t('news.cup.post')}</button>
            <button onClick={() => startPost('notice')}>{t('news.cup.postNotice')}</button>
            <button onClick={() => startPost('result')}>{t('news.board.postScore')}</button>
            <button onClick={() => startPost('registration')}>{t('news.board.postCup')}</button>
          </div>
          <VenueDesk key={sessionUserId} lang={currentLang} now={nowMs} onOpen={openArticle} />
        </div>}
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
                loadError={myArticlesError ? t('header.newsEvents.listError') : ''}
                onRetry={() => setOperatorRetry(value => value + 1)}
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
                key={editingArticle?.slug ?? draft ?? 'new'}
                draft={editingArticle ? null : draft}
                sports={Array.from(options.values())}
                selectedSport={selectedSport}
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

        {!listLoading && !listError && !showComposer && <>
          {section === 'home' && lead && (
            <SportsFrontPage key={JSON.stringify([lead, ...side].map(article => article.slug))}
              stories={[lead, ...side]} lang={currentLang} nowMs={nowMs} onOpen={openArticle} />
          )}
          {showBoard && (section === 'home' || section === 'fixture') && <Fixtures fixtures={fixtures} lang={currentLang} now={nowMs}
            full={section === 'fixture'} onOpen={openArticle} onAll={() => { setSection('fixture'); window.scrollTo({top:0}); }} />}
          {section !== 'fixture' && showBoard && (section !== 'home' || lead || authorizedVenueCount > 0 || !searchQuery.trim()) && (
            <VenueNewsBoard preview={preview} nowMs={nowMs} results={results} cups={cups} sport={selectedSport} section={section} lang={currentLang}
              onOpen={openArticle} onCreate={authorizedVenueCount > 0 ? startPost : undefined} />
          )}
          {visible.length === 0 && section === 'home' && (!showBoard || !!searchQuery.trim() || (!!sport && !authorizedVenueCount) || !articles.length) && (
            <div className="sports-empty">
              <h2>{selectedSport && !searchQuery.trim() ? t('news.desk.noMatch') : t('news.emptyTitle')}</h2>
              {(sport || selectedCategory !== 'ALL' || searchQuery.trim()) && (
                <ActionButton variant="outline" size="sm" onClick={resetFilters}>{t('news.clearFiltersBtn')}</ActionButton>
              )}
            </div>
          )}
          {section === 'home' && more.length > 0 && <section className="sports-more">
            <h2>{t('news.desk.other')}</h2>
            {more.map(item => <SportsStory key={item.id} item={item} lang={currentLang} nowMs={nowMs} onOpen={openArticle} />)}
          </section>}
        </>}
      </div>
    </section>
  );
};
