import { useState, type CSSProperties } from 'react';
import { useTranslation } from 'react-i18next';
import { useReducedMotion } from 'framer-motion';
import { ArrowUpRight, ChevronDown, ChartNoAxesColumn, Plus, Trophy } from 'lucide-react';
import type { NewsArticleItem } from '@shared/types/marketplace';
import { TournamentEntry } from './TournamentEntry';
import { isSafeExternalUrl, matchScore, registrationOpen, formatEventVnd } from './newsEventHelpers';
import { resolveBoardShowcaseMedia } from './newsMediaCatalog';
import { deadline, sportLabel, sportKey, vnDateKey, vnDay, vnPreviousDateKey, vnTime, type VenueStory } from './sportsDesk';

export type VenueDraft = 'result' | 'registration' | 'fixture' | 'notice';
interface BoardProps {
  preview: boolean;
  nowMs: number;
  results: VenueStory[];
  cups: VenueStory[];
  lang: string;
  sport: string;
  section: 'home' | VenueDraft;
  onOpen: (item: NewsArticleItem) => void;
  onCreate?: (kind: VenueDraft) => void;
}

function SportGroup({ items, score, lang, onOpen, preview }: Pick<BoardProps, 'lang' | 'onOpen' | 'preview'> & { items: VenueStory[]; score: boolean }) {
  const { t } = useTranslation();
  const [expanded, setExpanded] = useState(false);
  return (
    <div className="sports-group">
      <h3>{sportLabel(items[0].event.sportName, lang)} <span>{items.length}</span></h3>
      {(expanded ? items : items.slice(0, 3)).map(item => {
        const ev = item.event;
        if (score) return (
          <button key={item.slug} type="button" onClick={() => onOpen(item)} className="sports-result">
            <span className="sports-result-meta">{vnTime(ev.endsAt)} <i>·</i> {vnDay(ev.endsAt)} <i>·</i> {ev.venueName}</span>
            <span className={'sports-team' + (Number(ev.teamAScore) > Number(ev.teamBScore) ? ' is-winner' : '')}>
              <b aria-hidden>{(ev.teamA || '?').trim().slice(0, 1).toLocaleUpperCase(lang)}</b><span>{ev.teamA}</span>
            </span>
            <strong>{matchScore(ev)}</strong>
            <span className={'sports-team' + (Number(ev.teamBScore) > Number(ev.teamAScore) ? ' is-winner' : '')}>
              <span>{ev.teamB}</span><b aria-hidden>{(ev.teamB || '?').trim().slice(0, 1).toLocaleUpperCase(lang)}</b>
            </span>
          </button>
        );
        const link = ev.registrationUrl?.trim();
        const url = link && isSafeExternalUrl(link) ? link : null;
        const fee = ev.participationFeeVnd === 0 ? t('news.events.freeEntry') : formatEventVnd(ev.participationFeeVnd, lang);
        return (
          <div key={item.slug} className="sports-cup">
            <button type="button" onClick={() => onOpen(item)}>
              <span>{vnDay(ev.startsAt)} · {ev.venueName}</span>
              <strong>{item.title}</strong>
              <span>{[ev.format,ev.skillLevel,ev.registration && t('news.cup.'+ev.registration.mode)].filter(Boolean).join(' · ')}</span>
              {ev.registration && <span>{t('news.cup.places',{used:ev.registered ?? 0,total:ev.capacity})}</span>}
              <span>{t('news.board.until')} {vnTime(deadline(item))} · {vnDay(deadline(item))}{fee && <b> · {fee}</b>}</span>
            </button>
            {ev.registration ? <TournamentEntry item={item} lang={lang} preview={preview} /> : <a href={url || 'tel:' + ev.contactPhone} target={url ? '_blank' : undefined} rel="noopener noreferrer"
              onClick={e => { if (!registrationOpen(ev, Date.now())) e.preventDefault(); }}>
              {url ? t('news.board.register') : t('news.board.contact')}<ArrowUpRight size={15} aria-hidden />
            </a>}
          </div>
        );
      })}
      {items.length > 3 && <button className="sports-expand" type="button" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
        {expanded ? t('news.desk.less') : t('news.desk.more', { count: items.length - 3 })}<ChevronDown size={15} aria-hidden />
      </button>}
    </div>
  );
}

export function VenueNewsBoard({ results, cups, sport, section, lang, onOpen, onCreate, nowMs, preview }: BoardProps) {
  const { t } = useTranslation();
  const reduced = useReducedMotion();
  const [dateFilter, setDateFilter] = useState<'ALL' | 'TODAY' | 'YESTERDAY' | 'CUSTOM'>('ALL');
  const [customDate, setCustomDate] = useState('');
  const today = vnDateKey(nowMs);
  const yesterday = vnPreviousDateKey(nowMs);
  const filterDay = dateFilter === 'TODAY' ? today : dateFilter === 'YESTERDAY' ? yesterday : customDate;
  return (
    <div className="sports-board" data-section={section} data-testid="venue-news-board">
      {(['result', 'registration'] as const).map(kind => {
        if (section !== 'home' && section !== kind) return null;
        const score = kind === 'result';
        const groups = new Map<string, VenueStory[]>();
        const scoped = !score ? cups : !filterDay ? results : results.filter(item => vnDateKey(item.event.endsAt) === filterDay);
        for (const item of scoped) {
          const key = sportKey(item.event.sportName);
          if (!groups.has(key)) groups.set(key, []);
          groups.get(key)!.push(item);
        }
        const Icon = score ? ChartNoAxesColumn : Trophy;
        return (
          <section key={kind} id={'sports-' + kind}>
            <header>
              <h2><Icon size={20} aria-hidden />{score ? t('news.board.results') : t('news.desk.open')}</h2>
              {score && (results.length > 0 || section === 'result' || dateFilter !== 'ALL') && <div className="sports-date-filter" role="group" aria-label={t('news.desk.scoreDate')}>
                {(['ALL', 'TODAY', 'YESTERDAY'] as const).map(filter => <button type="button" key={filter} aria-pressed={dateFilter === filter}
                  onClick={() => { setDateFilter(filter); setCustomDate(''); }}>
                  {t(filter === 'ALL' ? 'news.desk.allDates' : filter === 'TODAY' ? 'news.desk.day' : 'news.desk.previousDay')}
                </button>)}
                <label className="sports-date-picker" title={t('news.desk.dateFilter')} data-selected={dateFilter === 'CUSTOM'}>
                  <input type="date" max={today} value={dateFilter === 'CUSTOM' ? customDate : ''} aria-label={t('news.desk.scoreDate')}
                    onChange={e => { setCustomDate(e.target.value); setDateFilter(e.target.value ? 'CUSTOM' : 'ALL'); }} />
                </label>
              </div>}
              {onCreate && <button type="button" onClick={() => onCreate(kind)}>
                <Plus size={15} aria-hidden />{score ? t('news.board.postScore') : t('news.board.postCup')}
              </button>}
            </header>
            {groups.size === 0 && (() => {
              const showcase = resolveBoardShowcaseMedia(kind, sport);
              const showDemoAction = !preview && !sport && !filterDay;
              return (
                <div
                  className="sports-empty-board"
                  style={{ '--sports-cover': `url("${showcase.cover}")` } as CSSProperties}
                >
                  {!reduced && (showcase.videoWebm || showcase.videoMp4) && (
                    <video
                      className="sports-empty-video"
                      poster={showcase.cover}
                      autoPlay
                      muted
                      loop
                      playsInline
                      preload="metadata"
                      aria-hidden="true"
                    >
                      {showcase.videoWebm && <source src={showcase.videoWebm} type="video/webm" />}
                      {showcase.videoMp4 && <source src={showcase.videoMp4} type="video/mp4" />}
                    </video>
                  )}
                  <div className="sports-empty-content">
                    {sport && <span>{sport}</span>}
                    <h3>{t(!score ? 'news.board.noCups' : dateFilter === 'ALL' ? 'news.board.noResults' : 'news.desk.noDay')}</h3>
                    {dateFilter === 'ALL' && (
                      <p className="sports-empty-sub">
                        {t(score ? 'news.board.noResultsSub' : 'news.board.noCupsSub')}
                      </p>
                    )}
                    <div className="sports-empty-actions">
                      {showDemoAction && (
                        <a className="sports-demo-link" href="?demo=1">
                          {t(score ? 'news.desk.tryDemo' : 'news.board.tryDemoCups')}
                          <ArrowUpRight size={14} aria-hidden />
                        </a>
                      )}
                      {onCreate && (
                        <button
                          type="button"
                          className="sports-empty-create"
                          onClick={() => onCreate(kind)}
                        >
                          <Plus size={14} aria-hidden />
                          <span>{score ? t('news.board.postScore') : t('news.board.postCup')}</span>
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })()}
            {Array.from(groups, ([key, items]) => (
              <SportGroup preview={preview} key={key} items={items} score={score} lang={lang} onOpen={onOpen} />
            ))}
          </section>
        );
      })}
    </div>
  );
}
