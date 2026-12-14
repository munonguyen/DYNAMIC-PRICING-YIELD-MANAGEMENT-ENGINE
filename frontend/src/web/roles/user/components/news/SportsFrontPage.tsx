import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useReducedMotion } from 'framer-motion';
import { Activity, ChevronLeft, ChevronRight, Clock3, Newspaper, Pause, Play } from 'lucide-react';
import type { NewsArticleItem } from '@shared/types/marketplace';
import { deriveEventTemporalStatus, matchScore, resolveArticleCover } from './newsEventHelpers';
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
  const [paused, setPaused] = useState(false);
  const [width, setWidth] = useState(0);
  const strip = useRef<HTMLDivElement>(null);
  const viewport = useRef<HTMLDivElement>(null);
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
      <div ref={viewport} className="sports-window" data-moving={scrolling && !paused}>
        <div className="sports-track" style={{ animationDuration: Math.max(width / 42, 10) + 's' }}>
          {(scrolling && !paused ? [false, true] : [false]).map(copy => (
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
      {scrolling && <button type="button" className="sports-pause" aria-label={t(paused ? 'news.desk.resume' : 'news.desk.pause')}
        aria-pressed={paused} onClick={() => {
          const frame = viewport.current;
          const first = strip.current;
          const offset = frame && first ? frame.getBoundingClientRect().x - first.getBoundingClientRect().x : 0;
          setPaused(!paused);
          if (frame) requestAnimationFrame(() => { frame.scrollLeft = paused ? 0 : offset; });
        }}>
        {paused ? <Play size={15} aria-hidden /> : <Pause size={15} aria-hidden />}
      </button>}
    </section>
  );
}

export function SportsStory({ item, lang, onOpen, nowMs, covers, selected }: StoryProps & {
  item: NewsArticleItem;
  nowMs: number;
  covers?: NewsArticleItem[];
  selected?: boolean;
}) {
  const { t } = useTranslation();
  const lead = !!covers;
  const ev = item.event;
  const score = matchScore(ev);
  const name = ev ? sportLabel(ev.sportName, lang) : t('news.categories.' + item.category);
  const meta = ev && (score ? t('news.board.final') : t('news.events.statuses.' + deriveEventTemporalStatus(ev, nowMs)));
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
      {lead && <span className="sports-flag">{t('news.desk.feature')}</span>}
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
  const [paused, setPaused] = useState(false);
  const [visible, setVisible] = useState(false);
  const [hidden, setHidden] = useState(document.hidden);
  const [focused, setFocused] = useState(false);
  const [touching, setTouching] = useState(false);
  const [announcement, setAnnouncement] = useState('');
  const feature = useRef<HTMLElement>(null);
  const reduced = useReducedMotion();
  const count = stories.length;
  const current = stories[index];
  const playing = count > 1 && !reduced && !paused && visible && !hidden && !focused && !touching;

  useEffect(() => {
    const node = feature.current;
    if (!node || count < 2 || reduced) return;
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

  function move(delta: number, manual = true) {
    const next = (index + delta + count) % count;
    setIndex(next);
    if (manual) setAnnouncement(stories[next].title);
  }

  return (
    <div className="sports-front" data-count={count - 1}>
      <section className="sports-feature" ref={feature} aria-label={t('news.desk.feature')}
        onPointerLeave={() => setTouching(false)}
        onPointerDown={e => { if (e.pointerType !== 'mouse') setTouching(true); }} onPointerUp={() => setTouching(false)}
        onPointerCancel={() => setTouching(false)} onLostPointerCapture={() => setTouching(false)}
        onFocus={e => setFocused(e.target.matches('.sports-lead:focus-visible'))} onBlur={() => setFocused(false)}>
        <SportsStory item={current} covers={stories} {...props} />
        {count > 1 && <div className="sports-switch">
          <span aria-hidden="true">{String(index + 1).padStart(2, '0')} / {String(count).padStart(2, '0')}</span>
          {!reduced && <button type="button" aria-label={t(paused ? 'news.desk.playSlides' : 'news.desk.pauseSlides')}
            onClick={() => setPaused(p => !p)}>
            {paused ? <Play size={16} aria-hidden /> : <Pause size={16} aria-hidden />}
          </button>}
          <button type="button" aria-label={t('news.desk.previous')} onClick={() => move(-1)}><ChevronLeft size={21} aria-hidden /></button>
          <button type="button" aria-label={t('news.desk.next')} onClick={() => move(1)}><ChevronRight size={21} aria-hidden /></button>
        </div>}
        <span className="sr-only" role="status" aria-atomic="true">{announcement}</span>
        {/* One animation drives both the visual progress and the change of story. */}
        {count > 1 && !reduced && <div className="sports-progress" aria-hidden="true">
          <span key={current.slug} data-playing={playing} onAnimationEnd={() => move(1, false)} />
        </div>}
      </section>
      {count > 1 && <aside>
        <h2>{t('news.desk.highlights')}</h2>
        {stories.slice(1).map(item => <SportsStory key={item.id} item={item} selected={item === current} {...props} />)}
      </aside>}
    </div>
  );
}
