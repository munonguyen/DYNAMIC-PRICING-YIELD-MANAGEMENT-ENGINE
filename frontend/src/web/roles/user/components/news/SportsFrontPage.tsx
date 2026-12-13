import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useReducedMotion } from 'framer-motion';
import { Activity, Pause, Play } from 'lucide-react';
import type { NewsArticleItem } from '@shared/types/marketplace';
import { deriveEventTemporalStatus, matchScore, resolveArticleCover } from './newsEventHelpers';
import { sportCover, sportLabel, vnTime, type VenueStory } from './sportsDesk';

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
  const scrolling = !reduced && items.length > 0;
  useEffect(() => {
    const node = strip.current;
    if (!node || !scrolling) return;
    const observer = new ResizeObserver(() => setWidth(node.offsetWidth));
    observer.observe(node);
    return () => observer.disconnect();
  }, [scrolling]);

  return (
    <section className="sports-ticker" aria-label={t('news.desk.today')} data-testid="scores-ticker">
      <h2><Activity size={17} aria-hidden />{t('news.desk.today')}</h2>
      <div ref={viewport} className="sports-window" data-moving={scrolling}>
        <div className="sports-track" data-paused={paused} style={{ animationDuration: Math.max(width / 47, 10) + 's' }}>
          {(scrolling ? [false, true] : [false]).map(copy => (
            <div className="sports-loop" key={String(copy)} ref={copy ? undefined : strip} aria-hidden={copy || undefined}>
              {!results.length && <span className="sports-none">{t('news.desk.noneToday')}</span>}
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
                  </> : <><b>{t('news.desk.latest')}</b><span>{item.title}</span></>}
                </button>
              ))}
            </div>
          ))}
        </div>
      </div>
      {scrolling && <button type="button" className="sports-pause" aria-label={t(paused ? 'news.desk.resume' : 'news.desk.pause')}
        onClick={() => { setPaused(!paused); if (viewport.current) viewport.current.scrollLeft = 0; }}>
        {paused ? <Play size={15} aria-hidden /> : <Pause size={15} aria-hidden />}
      </button>}
    </section>
  );
}

export function SportsStory({ item, lang, onOpen, nowMs, lead = false }: StoryProps & {
  item: NewsArticleItem;
  nowMs: number;
  lead?: boolean;
}) {
  const { t } = useTranslation();
  const ev = item.event;
  const score = matchScore(ev);
  const name = ev ? sportLabel(ev.sportName, lang) : t('news.categories.' + item.category);
  const meta = ev && (score ? t('news.board.final') : t('news.events.statuses.' + deriveEventTemporalStatus(ev, nowMs)));
  return (
    <button type="button" className={lead ? 'sports-lead' : 'sports-teaser'} onClick={() => onOpen(item)}>
      <img src={resolveArticleCover(item)} alt="" loading={lead ? 'eager' : 'lazy'}
        onError={e => {
          const fallback = sportCover(ev?.sportName ?? '');
          if (e.currentTarget.getAttribute('src') !== fallback) e.currentTarget.src = fallback;
        }} />
      <span className="sports-copy">
        <span className="sports-kicker">{name}{meta && '  /  ' + meta}</span>
        {score && ev && <span className="sports-pair">{ev.teamA} <b>{score}</b> {ev.teamB}</span>}
        {(!score || item.title !== [ev?.teamA, score, ev?.teamB].join(' ')) && <strong>{item.title}</strong>}
        <span className="sports-credit">{ev ? ev.venueName : item.authorName} · {item.publishedDate}</span>
      </span>
    </button>
  );
}
