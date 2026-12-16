import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { motion, useReducedMotion } from 'framer-motion';
import { ArrowRight, CalendarDays, ChevronRight, Clock3, MapPin, RefreshCw, Trophy, UsersRound } from 'lucide-react';
import { newsEventsApi } from '@shared/api/newsEventsApi';
import type { CupRoster, NewsArticleItem } from '@shared/types/marketplace';
import { deriveEventTemporalStatus, formatEventDateTimeVn, formatEventTimeWindowVn, resolveArticleCover } from './newsEventHelpers';
import { searchKey, sportLabel, vnDay, vnTime, type VenueStory } from './sportsDesk';
import { EntryDetails } from './TournamentEntry';

export function Fixtures({ fixtures, lang, now, full, onOpen, onAll }: {
  fixtures: VenueStory[]; lang: string; now: number; full: boolean;
  onOpen: (item: NewsArticleItem) => void; onAll: () => void;
}) {
  const { t } = useTranslation();
  const reduced = useReducedMotion();
  const [date, setDate] = useState('');
  const days = [...new Set(fixtures.map(f => vnDay(f.event.startsAt)))];
  const selected = full && days.includes(date) ? date : '';
  const visible = full ? fixtures.filter(f => !selected || vnDay(f.event.startsAt) === selected) : fixtures.slice(0,3);
  if (!full && !visible.length) return null;
  return <section className="venue-schedule">
    <header><h2><CalendarDays size={20}/>{t('news.cup.next')} <small>{fixtures.length}</small></h2>
      {!full && <button onClick={onAll}>{t('news.cup.all')}<ArrowRight size={16}/></button>}
    </header>
    {full && days.length > 0 && <div className="venue-days">
      {['', ...days].map(d => <button key={d} aria-pressed={d === selected} onClick={() => setDate(d)}>
        {!d ? t('news.desk.allDates') : d === vnDay(now) ? t('news.desk.day') : d === vnDay(now+86400000) ? t('news.cup.tomorrow') : d}
      </button>)}
    </div>}
    {!visible.length && <p>{t('news.cup.empty')}</p>}
    <div className="venue-games">
      {visible.map((item, i) => {
        const e = item.event;
        const live = Date.parse(e.startsAt) <= now;
        return <motion.button type="button" key={item.slug} onClick={() => onOpen(item)}
          initial={reduced ? false : { opacity: 0, y: 12 }} whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true }} transition={{ duration: .4, delay: (i%3)*.065 }}>
          <span className="venue-game-head" style={{backgroundImage:'linear-gradient(100deg,#092c21f5,#103226a8), url(' + JSON.stringify(resolveArticleCover(item)) + ')'}}>
            <b>{sportLabel(e.sportName,lang)}</b><span>{live ? t('news.cup.live') : vnDay(e.startsAt)}</span>
            <strong><Clock3 size={17}/>{vnTime(e.startsAt)} – {vnTime(e.endsAt)}</strong>
            <span>{e.format}</span>
          </span>
          <span className="venue-versus"><b>{e.teamA}</b><i>VS</i><b>{e.teamB}</b></span>
          <span className="venue-location"><MapPin size={16}/><span><b>{[e.venueName,e.courtName].filter(Boolean).join(' · ')}</b>{e.venueAddress}</span></span>
          <span className="venue-publisher">{item.authorName} · {item.authorRole}<ChevronRight size={16}/></span>
        </motion.button>;
      })}
    </div>
  </section>;
}

export function VenueDesk({ lang, now, onOpen, tenantId, initialExpanded = false }: { lang: string; now: number; onOpen: (item:NewsArticleItem)=>void; tenantId?: string | null; initialExpanded?: boolean }) {
  const { t } = useTranslation();
  const [expanded,setExpanded] = useState(initialExpanded);
  const [cups,setCups] = useState<NewsArticleItem[]>([]);
  const [cup,setCup] = useState<NewsArticleItem | null>(null);
  const [roster,setRoster] = useState<CupRoster | null>(null);
  const [page,setPage] = useState(0);
  const [refresh,setRefresh] = useState(0);
  const [loading,setLoading] = useState(false);
  const [error,setError] = useState(false);
  const [q,setQ] = useState('');
  useEffect(() => {
    if (!expanded) return;
    const c = new AbortController();
    setError(false);
    setLoading(true);
    setRoster(null);
    const load = async () => {
      if (cup) {
        const data = await newsEventsApi.roster(cup.slug,page,c.signal);
        if (!c.signal.aborted) setRoster(data);
      } else {
        const data = await newsEventsApi.managed(c.signal);
        if (!c.signal.aborted) setCups(tenantId ? data.filter(item => item.event?.tenantId === tenantId) : data);
      }
    };
    load().catch(() => { if (!c.signal.aborted) setError(true); }).finally(() => { if (!c.signal.aborted) setLoading(false); });
    return () => c.abort();
  },[expanded,cup,page,refresh,tenantId]);
  const filtered = cups.filter(a=>searchKey([a.title,a.event?.venueName,a.event?.sportName].join(' ')).includes(searchKey(q)));
  return <section className="venue-desk">
    <div className="venue-actions">
      <button type="button" aria-expanded={expanded} onClick={() => { setExpanded(!expanded); setCup(null); setRoster(null); }}>
        <Trophy size={17}/>{t('news.cup.manage')}</button>
      {expanded && <button type="button" onClick={() => setRefresh(refresh+1)}><RefreshCw size={15}/>{t('news.cup.refresh')}</button>}
      {cup && <button type="button" onClick={() => setCup(null)}>{t('news.cup.back')}</button>}
    </div>
    {expanded && <div className="venue-panel">
      {loading ? <p role="status">{t('news.loadingList')}</p> : error ? <p role="alert">{t('news.cup.error')}</p> :
        cup ? <>
          <h3><UsersRound size={20}/>{t('news.cup.players')} · {roster?.total ?? 0}</h3>
          <b>{cup.title}</b><p>{cup.event?.venueName} · {cup.event?.format}</p>
          {roster && <p className="text-sm text-neutral-600">{t('news.cup.page', { page: page + 1, total: Math.max(1, Math.ceil(roster.total / 25)) })} · {t('news.cup.places', { used: roster.total, total: cup.event?.capacity })}</p>}
          <div className="venue-roster">
            {roster?.entries.map((r,i) => <details key={r.submittedAt + r.entry.email} className="my-2 rounded-xl border border-neutral-200 bg-white">
              <summary className="flex min-h-14 cursor-pointer flex-wrap items-center gap-3 px-4 py-3 text-sm marker:text-emerald-700">
                <span className="text-xs font-bold text-neutral-400">{page * 25 + i + 1}</span>
                <span className="min-w-0 flex-1"><b className="block break-words">{r.entry.teamName || r.entry.players[0]?.name}</b><span className="text-xs text-neutral-600">{t('news.cup.' + cup.event!.registration!.mode)} · {r.entry.players.length} {t('news.cup.members')}</span></span>
                <span className="text-xs text-neutral-600">{r.entry.phone}<span className="block">{formatEventDateTimeVn(r.submittedAt, lang)}</span></span>
                <span className="text-xs font-semibold text-[#16422C]">{t('news.cup.details')}</span>
              </summary>
              <EntryDetails receipt={r} question={cup.event?.registration?.question} lang={lang} />
            </details>)}
          </div>
          {roster && !roster.entries.length && <p>{t('news.cup.none')}</p>}
          <div className="venue-actions">
            {page>0 && <button onClick={()=>setPage(page-1)}>{t('news.cup.previous')}</button>}
            {roster && (page+1)*25 < roster.total && <button onClick={()=>setPage(page+1)}>{t('news.cup.more')}</button>}
          </div>
        </> : <>
          <input type="search" value={q} onChange={e=>setQ(e.target.value)} placeholder={t('news.cup.filter')} aria-label={t('news.cup.filter')} />
          {!filtered.length && <p>{t(q ? 'news.emptyTitle' : 'news.cup.noCups')}</p>}
          {filtered.map(item => {
            const e = item.event!;
            return <button type="button" className="venue-row" key={item.slug} onClick={() => {
              if (e.registration) { setPage(0); setCup(item); } else onOpen(item);
            }}>
              <span><b>{item.title}</b>{e.venueName} · {sportLabel(e.sportName,lang)} · {item.authorName}
                <small>{formatEventTimeWindowVn(e.startsAt,e.endsAt,lang)} · {t('news.events.statuses.'+deriveEventTemporalStatus(e,now))}</small></span>
              <strong>{e.registration ? t('news.cup.places',{used:e.registered ?? 0,total:e.capacity}) : t('news.cup.externalNote')}<ChevronRight size={17}/></strong>
            </button>;
          })}
        </>}
    </div>}
  </section>;
}
