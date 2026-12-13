import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ArrowUpRight, ChevronDown, ChartNoAxesColumn, Plus, Trophy } from 'lucide-react';
import type { NewsArticleItem } from '@shared/types/marketplace';
import { isSafeExternalUrl, matchScore, registrationOpen, formatEventVnd } from './newsEventHelpers';
import { deadline, sportLabel, sportKey, vnDay, vnTime, type VenueStory } from './sportsDesk';

export type VenueDraft = 'result' | 'registration';
interface BoardProps {
  results: VenueStory[];
  cups: VenueStory[];
  lang: string;
  sport: string;
  section: 'home' | VenueDraft;
  onOpen: (item: NewsArticleItem) => void;
  onCreate?: (kind: VenueDraft) => void;
}

function SportGroup({ items, score, lang, onOpen }: Pick<BoardProps, 'lang' | 'onOpen'> & { items: VenueStory[]; score: boolean }) {
  const { t } = useTranslation();
  const [expanded, setExpanded] = useState(false);
  return (
    <div className="sports-group">
      <h3>{sportLabel(items[0].event.sportName, lang)} <span>{items.length}</span></h3>
      {(expanded ? items : items.slice(0, 3)).map(item => {
        const ev = item.event;
        if (score) return (
          <button key={item.slug} type="button" onClick={() => onOpen(item)} className="sports-result">
            <span>{ev.venueName} · {vnTime(ev.endsAt)} · {vnDay(ev.endsAt)}</span>
            <span>{ev.teamA}</span><strong>{matchScore(ev)}</strong><span>{ev.teamB}</span>
          </button>
        );
        const link = ev.registrationUrl?.trim();
        const url = link && isSafeExternalUrl(link) ? link : null;
        const fee = ev.participationFeeVnd === 0 ? t('news.events.freeEntry') : formatEventVnd(ev.participationFeeVnd, lang);
        return (
          <div key={item.slug} className="sports-cup">
            <button type="button" onClick={() => onOpen(item)}>
              <span>{ev.venueName}{fee && ' · ' + fee}</span>
              <strong>{item.title}</strong>
              <span>{t('news.board.until')} {vnTime(deadline(item))} · {vnDay(deadline(item))}</span>
            </button>
            <a href={url || 'tel:' + ev.contactPhone} target={url ? '_blank' : undefined} rel="noopener noreferrer"
              onClick={e => { if (!registrationOpen(ev, Date.now())) e.preventDefault(); }}>
              {url ? t('news.board.register') : t('news.board.contact')}<ArrowUpRight size={15} aria-hidden />
            </a>
          </div>
        );
      })}
      {items.length > 3 && <button className="sports-expand" type="button" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
        {expanded ? t('news.desk.less') : t('news.desk.more', { count: items.length - 3 })}<ChevronDown size={15} aria-hidden />
      </button>}
    </div>
  );
}

export function VenueNewsBoard({ results, cups, sport, section, lang, onOpen, onCreate }: BoardProps) {
  const { t } = useTranslation();
  return (
    <div className="sports-board" data-section={section} data-testid="venue-news-board">
      {(['result', 'registration'] as const).map(kind => {
        if (section !== 'home' && section !== kind) return null;
        const score = kind === 'result';
        const groups = new Map<string, VenueStory[]>();
        for (const item of score ? results : cups) {
          const key = sportKey(item.event.sportName);
          if (!groups.has(key)) groups.set(key, []);
          groups.get(key)!.push(item);
        }
        const Icon = score ? ChartNoAxesColumn : Trophy;
        return (
          <section key={kind} id={'sports-' + kind}>
            <header>
              <h2><Icon size={20} aria-hidden />{score ? t('news.board.results') : t('news.desk.open')}</h2>
              {onCreate && <button type="button" onClick={() => onCreate(kind)}>
                <Plus size={15} aria-hidden />{score ? t('news.board.postScore') : t('news.board.postCup')}
              </button>}
            </header>
            {groups.size === 0 && <p>{sport && <strong>{sport} · </strong>}{score ? t('news.board.noResults') : t('news.board.noCups')}</p>}
            {Array.from(groups, ([key, items]) => (
              <SportGroup key={key} items={items} score={score} lang={lang} onOpen={onOpen} />
            ))}
          </section>
        );
      })}
    </div>
  );
}
