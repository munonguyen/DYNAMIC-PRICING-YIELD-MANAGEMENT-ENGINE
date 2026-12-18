import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useReducedMotion } from 'framer-motion';
import { Activity, ChevronLeft, ChevronRight, Clock3, Film, Newspaper, Pause, Play } from 'lucide-react';
import type { NewsArticleItem } from '@shared/types/marketplace';
import { deriveEventTemporalStatus, matchScore, resolveArticleCover } from './newsEventHelpers';
import { resolveNewsMedia } from './newsMediaCatalog';
import { sportCover, sportLabel, vnDay, vnTime, type VenueStory } from './sportsDesk';

interface StoryProps {
  lang: string;
  onOpen: (item: NewsArticleItem) => void;
}

interface TickerProps extends StoryProps {
  results: VenueStory[];
  headlines: NewsArticleItem[];
}

export function ScoresTicker({ results, headlines, lang, onOpen }: TickerProps) {
  const { t } = useTranslation();
  const reduced = useReducedMotion();
  const [width, setWidth] = useState(0);
  const strip = useRef<HTMLDivElement>(null);
  const items = results.length ? results : headlines.slice(0, 4);
  const label = t(results.length || !items.length ? 'news.desk.today' : 'news.desk.latest');
  const Icon = results.length || !items.length ? Activity : Newspaper;
  const scrolling = !reduced && items.length > 0;
  useEffect(() => {
    const node = strip.current;
    if (!node || !scrolling) return;
    const observer = new ResizeObserver(() => setWidth(node.offsetWidth));
    observer.observe(node);
    return () => observer.disconnect();
  }, [scrolling]);

  return (
    <section className="sports-ticker" aria-label={label} data-testid="scores-ticker">
      <h2><Icon size={17} aria-hidden />{label}</h2>
      <div className="sports-window" data-moving={scrolling}>
        <div className="sports-track" style={{ animationDuration: Math.max(width / 42, 10) + 's' }}>
          {(scrolling ? [false, true] : [false]).map(copy => (
            <div className="sports-loop" key={String(copy)} ref={copy ? undefined : strip} aria-hidden={copy || undefined}>
              {!items.length && <span className="sports-none">{t('news.desk.noneToday')}</span>}
              {items.map(item => (
                <button type="button" key={item.slug} onClick={() => onOpen(item)} tabIndex={copy ? -1 : 0}
                  onFocus={e => {
                    if (!copy && e.currentTarget.matches(':focus-visible')) {
                      e.currentTarget.scrollIntoView({ block: 'nearest', inline: 'nearest' });
                    }
                  }}>
                  {results.length && item.event ? <>
                    <b>{sportLabel(item.event.sportName, lang)}</b>
                    <time dateTime={item.event.endsAt}>{vnTime(item.event.endsAt)}</time>
                    <span>{item.event.teamA}</span><strong>{matchScore(item.event)}</strong><span>{item.event.teamB}</span>
                    <small>{item.event.venueName}</small>
                  </> : <><b>{item.event ? sportLabel(item.event.sportName, lang) : t('news.categories.' + item.category)}</b><span>{item.title}</span></>}
                </button>
              ))}
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

export function SportsStory({ item, lang, onOpen, nowMs, covers, selected, playingVideo = false }: StoryProps & {
  item: NewsArticleItem;
  nowMs: number;
  covers?: NewsArticleItem[];
  selected?: boolean;
  playingVideo?: boolean;
}) {
  const { t } = useTranslation();
  const reduced = useReducedMotion();
  const lead = !!covers;
  const ev = item.event;
  const score = matchScore(ev);
  const name = ev ? sportLabel(ev.sportName, lang) : t('news.categories.' + item.category);
  const meta = ev && (score ? t('news.board.final') : t('news.events.statuses.' + deriveEventTemporalStatus(ev, nowMs)));
  const activeMedia = resolveNewsMedia(item);
  const [videoReady, setVideoReady] = useState(false);
  const videoRef = useRef<HTMLVideoElement | null>(null);

  useEffect(() => {
    setVideoReady(false);
  }, [item.slug, activeMedia.videoWebm, activeMedia.videoMp4]);

  useEffect(() => {
    const v = videoRef.current;
    if (!v || !lead || reduced) return;
    if (playingVideo) {
      const p = v.play();
      if (p && typeof p.catch === 'function') p.catch(() => {});
    } else {
      v.pause();
    }
  }, [playingVideo, lead, reduced, item.slug]);

  const showMotionReel = lead && !reduced && Boolean(activeMedia.videoWebm || activeMedia.videoMp4);

  return (
    <button type="button" className={lead ? 'sports-lead' : 'sports-teaser'}
      aria-current={selected || undefined} onClick={() => onOpen(item)}>
      {(covers ?? [item]).map(story => (
        <img key={story.slug} src={resolveArticleCover(story)} alt="" loading={lead ? 'eager' : 'lazy'}
          data-active={story === item} fetchPriority={lead && story === item ? 'high' : 'auto'}
          onError={e => {
            const fallback = sportCover(story.event?.sportName ?? '');
            if (e.currentTarget.getAttribute('src') !== fallback) e.currentTarget.src = fallback;
          }} />
      ))}
      {showMotionReel && (
        <video
          key={`video-${item.slug}`}
          ref={videoRef}
          className="sports-lead-video"
          data-ready={videoReady}
          poster={activeMedia.cover}
          autoPlay
          muted
          loop
          playsInline
          preload="metadata"
          aria-hidden="true"
          onCanPlay={() => setVideoReady(true)}
          onError={() => setVideoReady(false)}
        >
          {activeMedia.videoWebm && <source src={activeMedia.videoWebm} type="video/webm" />}
          {activeMedia.videoMp4 && <source src={activeMedia.videoMp4} type="video/mp4" />}
        </video>
      )}
      {lead && (
        <span className="sports-flag-row">
          <span className="sports-flag">{t('news.desk.feature')}</span>
          {showMotionReel && (
            <span className="sports-reel-badge" aria-hidden="true">
              <Film size={12} />
              <span>HD</span>
            </span>
          )}
        </span>
      )}
      <span className="sports-copy" key={item.slug}>
        <span className="sports-kicker">{name}{meta && '  /  ' + meta}</span>
        {score && ev && <span className="sports-pair"><span>{ev.teamA}</span> <b>{score}</b> <span>{ev.teamB}</span></span>}
        {(!score || item.title !== [ev?.teamA, score, ev?.teamB].join(' ')) && <strong>{item.title}</strong>}
        <span className="sports-credit">{ev ? ev.venueName : item.authorName} · {ev ? (score ? vnDay(ev.endsAt) : vnTime(ev.startsAt) + ' · ' + vnDay(ev.startsAt)) : item.publishedDate}
          {lead && !ev && item.readMinutes > 0 && <span><Clock3 size={14} aria-hidden />{t('news.desk.read', { count: item.readMinutes })}</span>}
        </span>
      </span>
    </button>
  );
}

export function SportsFrontPage({ stories, ...props }: StoryProps & { stories: NewsArticleItem[]; nowMs: number }) {
  const { t } = useTranslation();
  const [index, setIndex] = useState(0);
  const [visible, setVisible] = useState(false);
  const [hidden, setHidden] = useState(document.hidden);
  const [focused, setFocused] = useState(false);
  const [touching, setTouching] = useState(false);
  const [userPaused, setUserPaused] = useState(false);
  const feature = useRef<HTMLElement>(null);
  const reduced = useReducedMotion();
  const count = stories.length;
  const safeIndex = index % Math.max(count, 1);
  const current = stories[safeIndex];
  const playing = count > 1 && !reduced && visible && !hidden && !focused && !touching && !userPaused;

  useEffect(() => {
    const node = feature.current;
    if (!node || count < 1 || reduced) return;
    const observer = new IntersectionObserver(([entry]) => setVisible(entry.intersectionRatio >= 0.1), { threshold: 0.1 });
    observer.observe(node);
    const syncVisibility = () => setHidden(document.hidden);
    syncVisibility();
    document.addEventListener('visibilitychange', syncVisibility);
    return () => {
      observer.disconnect();
      document.removeEventListener('visibilitychange', syncVisibility);
    };
  }, [count, reduced]);

  const stepSlide = (delta: number) => {
    if (count < 2) return;
    setIndex((prev) => (prev + delta + count) % count);
  };

  return (
    <div className="sports-front" data-count={count - 1}>
      <section className="sports-feature" ref={feature} aria-live="off" aria-label={t('news.desk.feature')}
        onPointerLeave={() => setTouching(false)}
        onPointerDown={e => { if (e.pointerType !== 'mouse') setTouching(true); }} onPointerUp={() => setTouching(false)}
        onPointerCancel={() => setTouching(false)} onLostPointerCapture={() => setTouching(false)}
        onFocus={e => setFocused(e.target.matches('.sports-lead:focus-visible'))} onBlur={() => setFocused(false)}>
        <SportsStory item={current} covers={stories} playingVideo={!userPaused && !hidden && visible} {...props} />
        {count > 1 && (
          <div className="sports-hero-controls">
            <div className="sports-hero-dots" role="tablist" aria-label={t('news.desk.highlights')}>
              {stories.map((story, idx) => (
                <button
                  key={story.slug}
                  type="button"
                  role="tab"
                  aria-selected={idx === safeIndex}
                  aria-label={story.title}
                  onClick={() => setIndex(idx)}
                />
              ))}
            </div>
            <div className="sports-hero-btns">
              <button
                type="button"
                aria-label={t('news.desk.previous')}
                title={t('news.desk.previous')}
                onClick={() => stepSlide(-1)}
              >
                <ChevronLeft size={16} aria-hidden />
              </button>
              <button
                type="button"
                aria-label={userPaused ? t('news.desk.playSlides') : t('news.desk.pauseSlides')}
                title={userPaused ? t('news.desk.playSlides') : t('news.desk.pauseSlides')}
                onClick={() => setUserPaused((p) => !p)}
              >
                {userPaused ? <Play size={14} aria-hidden /> : <Pause size={14} aria-hidden />}
              </button>
              <button
                type="button"
                aria-label={t('news.desk.next')}
                title={t('news.desk.next')}
                onClick={() => stepSlide(1)}
              >
                <ChevronRight size={16} aria-hidden />
              </button>
            </div>
          </div>
        )}
        {/* One animation drives both the visual progress and the change of story. */}
        {count > 1 && !reduced && <div className="sports-progress" aria-hidden="true">
          <span key={`${current.slug}-${safeIndex}`} data-playing={playing} onAnimationEnd={() => setIndex((safeIndex + 1) % count)} />
        </div>}
      </section>
      {count > 1 && <aside>
        <h2>{t('news.desk.highlights')}</h2>
        {stories.slice(1).map(item => <SportsStory key={item.id} item={item} selected={item === current} {...props} />)}
      </aside>}
    </div>
  );
}
