import { useTranslation } from 'react-i18next';
import { ArrowUpRight, ChevronRight, Clock3, Plus, Trophy, ChartNoAxesColumn } from 'lucide-react';
import type { NewsArticleItem } from '@shared/types/marketplace';
import { formatEventDateTimeVn, getTeamInitials, isSafeExternalUrl, matchScore, registrationOpen } from './newsEventHelpers';

export type VenueDraft = 'result' | 'registration';
interface BoardProps {
  articles: NewsArticleItem[];
  nowMs: number;
  lang: string;
  onOpen: (item: NewsArticleItem) => void;
  onBrowse: (category: 'MATCH' | 'TOURNAMENT') => void;
  onCreate?: (kind: VenueDraft) => void;
}

export function VenueNewsBoard({ articles, nowMs, lang, onOpen, onBrowse, onCreate }: BoardProps) {
  const { t } = useTranslation();
  const results = articles.filter(a => a.category === 'MATCH' && a.event && matchScore(a.event) && Date.parse(a.event.endsAt) <= nowMs)
    .sort((a, b) => Date.parse(b.event!.endsAt) - Date.parse(a.event!.endsAt)).slice(0, 3);
  const cutoff = (a: NewsArticleItem) => a.event!.registrationDeadline || a.event!.startsAt;
  const open = articles.filter(a => a.category === 'TOURNAMENT' && a.event && registrationOpen(a.event, nowMs))
    .sort((a, b) => Date.parse(cutoff(a)) - Date.parse(cutoff(b))).slice(0, 3);
  return (
    <div className="mt-6 grid min-w-0 gap-4 lg:grid-cols-2 lg:gap-7" data-testid="venue-news-board">
      {(['result', 'registration'] as const).map(kind => {
        const score = kind === 'result';
        const items = score ? results : open;
        const Icon = score ? ChartNoAxesColumn : Trophy;
        return (
          <section key={kind} className="flex min-w-0 flex-col overflow-hidden rounded-3xl border border-neutral-200 bg-white">
            <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 sm:px-5">
              <h2 className="flex items-center gap-2.5 text-base font-bold tracking-tight text-[#16422C]">
                <span className="grid size-8 place-items-center rounded-full bg-[#E7F7D4]"><Icon size={17} aria-hidden /></span>
                {score ? t('news.board.results') : t('news.board.registration')}
              </h2>
              {onCreate && <button type="button" onClick={() => onCreate(kind)} className="ap-news-focus inline-flex min-h-10 cursor-pointer items-center gap-1 rounded-full bg-[#16422C] px-3 text-xs font-semibold text-white hover:bg-[#0F172A]">
                <Plus size={14} aria-hidden />{score ? t('news.board.postScore') : t('news.board.postCup')}
              </button>}
            </div>
            {!items.length && <p className="px-4 pb-4 text-sm text-neutral-600 sm:px-5">{score ? t('news.board.noResults') : t('news.board.noCups')}</p>}
            {items.map(item => {
              const ev = item.event!;
              const url = ev.registrationUrl?.trim() && isSafeExternalUrl(ev.registrationUrl) ? ev.registrationUrl.trim() : null;
              return <div key={item.slug} className="mx-4 border-t border-neutral-100 py-3 sm:mx-5">
                {score ? <button type="button" onClick={() => onOpen(item)} className="ap-news-focus group block w-full cursor-pointer text-[#0F172A]">
                  <span className="mb-2 flex flex-wrap justify-between gap-1 text-left text-[11px] font-medium text-neutral-600">
                    <span className="break-words">{ev.sportName} · {ev.venueName}</span>
                    <span>{formatEventDateTimeVn(ev.endsAt, lang).split(' · ')[0]}</span>
                  </span>
                  <span className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2 text-sm font-semibold sm:gap-4">
                    <span className="flex items-center justify-end gap-2 text-right [overflow-wrap:anywhere]">{ev.teamA}<span className="hidden size-9 shrink-0 place-items-center rounded-xl bg-[#16422C] text-xs font-bold text-white sm:grid">{getTeamInitials(ev.teamA, 'A')}</span></span>
                    <span className="flex flex-col items-center"><strong className="whitespace-nowrap text-2xl font-bold tracking-tight tabular-nums group-hover:text-[#16422C]">{matchScore(ev)}</strong><span className="text-[10px] font-semibold uppercase tracking-wider text-[#396047]">{t('news.board.final')}</span></span>
                    <span className="flex items-center gap-2 text-left [overflow-wrap:anywhere]"><span className="hidden size-9 shrink-0 place-items-center rounded-xl bg-[#E7F7D4] text-xs font-bold text-[#16422C] sm:grid">{getTeamInitials(ev.teamB, 'B')}</span>{ev.teamB}</span>
                  </span>
                </button> : <div className="flex flex-wrap items-center justify-between gap-3">
                  <button type="button" onClick={() => onOpen(item)} className="ap-news-focus min-w-0 flex-1 basis-52 cursor-pointer text-left [overflow-wrap:anywhere]">
                    <span className="block text-[11px] font-medium text-neutral-600">{ev.sportName} · {ev.venueName}</span>
                    <strong className="my-1 block text-base leading-tight text-[#0F172A] hover:underline">{item.title}</strong>
                    <span className="flex items-center gap-1 text-xs font-medium text-[#396047]"><Clock3 size={13} className="shrink-0" aria-hidden />{t('news.board.until')} {formatEventDateTimeVn(cutoff(item), lang)}</span>
                  </button>
                  <a href={url || 'tel:' + ev.contactPhone} target={url ? '_blank' : undefined} rel="noopener noreferrer" onClick={e => { if (!registrationOpen(ev, Date.now())) e.preventDefault(); }} className="ap-news-focus inline-flex min-h-11 items-center gap-1 rounded-full bg-[#16422C] px-4 text-xs font-semibold text-white hover:bg-[#0F172A]">
                    {url ? t('news.board.register') : t('news.board.contact')}<ArrowUpRight size={15} aria-hidden />
                  </a>
                </div>}
              </div>;
            })}
            {items.length > 0 && <button type="button" onClick={() => onBrowse(score ? 'MATCH' : 'TOURNAMENT')} className="ap-news-focus mt-auto flex min-h-11 w-full cursor-pointer items-center justify-between border-t border-neutral-100 bg-[#F7FAF6] px-5 text-xs font-semibold text-[#16422C] hover:underline">
              {score ? t('news.board.allMatches') : t('news.board.allCups')}<ChevronRight size={14} aria-hidden />
            </button>}
          </section>
        );
      })}
    </div>
  );
}
