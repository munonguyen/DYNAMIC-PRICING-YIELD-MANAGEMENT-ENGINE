import { useEffect, useMemo, useState } from 'react';
import { ArrowUpRight, Building2, RefreshCw, Trophy, Users } from 'lucide-react';
import { marketplaceApi } from '@shared/api/marketplaceApi';
import type { CourtRatingSummaries, PublicRankings, RankingPeriod, RankingVenue } from '@shared/types/marketplace';

interface RankingsPageProps {
  onBrowseVenueCourts: (venueName: string) => void;
}

const periods: Array<{ key: RankingPeriod; label: string }> = [
  { key: 'WEEK', label: 'Tuần này' },
  { key: 'MONTH', label: 'Tháng này' },
  { key: 'ALL_TIME', label: 'Tất cả thời gian' },
];
const numbers = new Intl.NumberFormat('vi-VN');
const date = new Intl.DateTimeFormat('vi-VN', { dateStyle: 'medium', timeZone: 'Asia/Ho_Chi_Minh' });
const ratingNumber = new Intl.NumberFormat('vi-VN', { minimumFractionDigits: 1, maximumFractionDigits: 2 });

function venueRating(venue: RankingVenue, ratings: CourtRatingSummaries | null) {
  let count = 0;
  let score = 0;
  for (const groupId of venue.groupIds) {
    const rating = ratings?.[groupId];
    if (!rating || rating.totalCount <= 0 || !Number.isFinite(rating.avgRating)) continue;
    count += rating.totalCount;
    score += rating.avgRating * rating.totalCount;
  }
  return { count, value: count > 0 ? score / count : null };
}

export function RankingsPage({ onBrowseVenueCourts }: RankingsPageProps) {
  const [period, setPeriod] = useState<RankingPeriod>('MONTH');
  const [tab, setTab] = useState<'PLAYERS' | 'VENUES'>('PLAYERS');
  const [search, setSearch] = useState('');
  const [snapshot, setSnapshot] = useState<PublicRankings | null>(null);
  const [ratings, setRatings] = useState<CourtRatingSummaries | null>(null);
  const [error, setError] = useState('');
  const [refresh, setRefresh] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setSnapshot(null);
    setError('');
    marketplaceApi.getPublicRankings(period, controller.signal)
      .then(result => { if (!controller.signal.aborted) setSnapshot(result); })
      .catch(() => { if (!controller.signal.aborted) setError('Chưa tải được bảng xếp hạng.'); });
    return () => controller.abort();
  }, [period, refresh]);

  useEffect(() => {
    const controller = new AbortController();
    marketplaceApi.getCourtRatingSummaries(controller.signal)
      .then(result => { if (!controller.signal.aborted) setRatings(result); })
      .catch(() => { if (!controller.signal.aborted) setRatings(null); });
    return () => controller.abort();
  }, [refresh]);

  const venues = useMemo(() => (snapshot?.venues ?? []).map(venue => ({ ...venue, rating: venueRating(venue, ratings) }))
    .sort((a, b) => b.checkIns - a.checkIns || (b.rating.value ?? -1) - (a.rating.value ?? -1)
      || b.bookings - a.bookings || a.venueId.localeCompare(b.venueId)), [snapshot, ratings]);
  const playerTab = tab === 'PLAYERS';
  const query = search.trim().toLocaleLowerCase('vi-VN');
  const listedPlayers = (snapshot?.players ?? []).map((player, index) => ({ ...player, rank: index + 1 }))
    .filter(player => player.name.toLocaleLowerCase('vi-VN').includes(query));
  const listedVenues = venues.map((venue, index) => ({ ...venue, rank: index + 1 }))
    .filter(venue => venue.name.toLocaleLowerCase('vi-VN').includes(query));
  const rows = playerTab ? listedPlayers.length : listedVenues.length;

  return (
    <main className="mx-auto min-h-[64vh] max-w-[1120px] px-4 pb-20 pt-28 sm:px-7">
      <header className="rounded-[28px] bg-[#143B2D] px-5 py-7 text-white sm:px-9 sm:py-9">
        <Trophy className="mb-4 text-[#C7E4A9]" aria-hidden="true" />
        <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">Bảng xếp hạng ArenaPulse</h1>
        <p className="mt-2 text-sm text-[#DEEEE4]">Xếp theo số ca đã check-in trong kỳ.</p>
      </header>
      <section aria-label="Bảng xếp hạng" className="mt-6 overflow-hidden rounded-[24px] border border-[#DCE8DE] bg-white shadow-sm">
        <div className="flex flex-wrap justify-between gap-3 border-b border-[#E3ECE4] px-4 py-4 sm:px-6">
          <div className="flex flex-wrap gap-2">
            {periods.map(({ key, label }) => (
              <button key={key} type="button" aria-pressed={period === key}
                className="rounded-lg border border-[#D8E5DC] px-3 py-2 text-xs font-semibold text-[#20583E] aria-pressed:bg-[#E4F2E8]"
                onClick={() => setPeriod(key)}>{label}</button>
            ))}
          </div>
          <button type="button" className="inline-flex items-center gap-1.5 rounded-lg border border-[#D8E5DC] px-3 py-2 text-xs font-semibold text-[#20583E]"
            onClick={() => setRefresh(value => value + 1)}>
            <RefreshCw size={14} aria-hidden="true" /> Làm mới
          </button>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-4 sm:px-6">
          <div className="flex gap-2">
            <button type="button" aria-pressed={playerTab} onClick={() => setTab('PLAYERS')}
              className="inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-semibold text-[#3C6050] aria-pressed:bg-[#16422C] aria-pressed:text-white">
              <Users size={15} aria-hidden="true" /> Người chơi
            </button>
            <button type="button" aria-pressed={!playerTab} onClick={() => setTab('VENUES')}
              className="inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-semibold text-[#3C6050] aria-pressed:bg-[#16422C] aria-pressed:text-white">
              <Building2 size={15} aria-hidden="true" /> Cơ sở
            </button>
          </div>
          <input type="search" aria-label="Tìm trong bảng xếp hạng" value={search}
            placeholder={playerTab ? 'Tìm mã người chơi' : 'Tìm tên cơ sở'}
            className="min-w-0 rounded-lg border border-[#D8E5DC] px-3 py-2 text-xs text-[#254738]"
            onChange={event => setSearch(event.target.value)} />
          {snapshot && <p className="text-xs tabular-nums text-[#4A6857]">
            {snapshot.period === 'ALL_TIME' ? 'Đến ' : `${date.format(new Date(snapshot.since))} – `}
            {date.format(new Date(snapshot.until))} · Giờ Việt Nam
          </p>}
        </div>
        {!snapshot && <p className="px-4 pb-6 text-sm text-[#476455] sm:px-6" role={error ? 'alert' : 'status'}>{error || 'Đang tải hoạt động trong kỳ…'}</p>}
        {snapshot && rows === 0 && <p className="px-4 pb-6 text-sm text-[#476455] sm:px-6">{query ? "Không có kết quả phù hợp." : "Chưa có hoạt động đủ điều kiện trong kỳ này."}</p>}
        {snapshot && rows > 0 && (
          <div className="overflow-x-auto">
            <table className="min-w-[34rem] w-full border-collapse text-left text-sm">
              <thead className="bg-[#F2F7F2] text-xs font-semibold text-[#385B46]">
                <tr>
                  <th scope="col" className="w-16 px-4 py-3">Hạng</th>
                  <th scope="col" className="px-4 py-3">{playerTab ? 'Người chơi' : 'Cơ sở'}</th>
                  <th scope="col" className="px-4 py-3 text-right">Ca check-in</th>
                  <th scope="col" className="px-4 py-3 text-right">Lượt đặt</th>
                  <th scope="col" className="px-4 py-3 text-right">{playerTab ? 'Giờ theo ca check-in' : 'Đánh giá tích lũy'}</th>
                </tr>
              </thead>
              <tbody>
                {playerTab ? listedPlayers.map((player) => (
                  <tr key={player.name} className="border-t border-[#EAF0EA] text-[#243D2F]">
                    <td className="px-4 py-3 font-bold text-[#226745]">{player.rank}</td>
                    <th scope="row" className="px-4 py-3 font-semibold">{player.name}</th>
                    <td className="px-4 py-3 text-right tabular-nums">{numbers.format(player.checkIns)}</td>
                    <td className="px-4 py-3 text-right tabular-nums">{numbers.format(player.bookings)}</td>
                    <td className="px-4 py-3 text-right tabular-nums">{numbers.format(Math.round(player.minutes / 6) / 10)} giờ</td>
                  </tr>
                )) : listedVenues.map((venue) => (
                  <tr key={venue.venueId} className="border-t border-[#EAF0EA] text-[#243D2F]">
                    <td className="px-4 py-3 font-bold text-[#226745]">{venue.rank}</td>
                    <th scope="row" className="px-4 py-3">
                      <button type="button" className="inline-flex items-center gap-1 text-left font-semibold text-[#16422C] hover:underline"
                        onClick={() => onBrowseVenueCourts(venue.name)}>{venue.name} <ArrowUpRight size={13} aria-hidden="true" /></button>
                    </th>
                    <td className="px-4 py-3 text-right tabular-nums">{numbers.format(venue.checkIns)}</td>
                    <td className="px-4 py-3 text-right tabular-nums">{numbers.format(venue.bookings)}</td>
                    <td className="px-4 py-3 text-right tabular-nums">
                      {venue.rating.value == null ? 'Chưa có dữ liệu' : `${ratingNumber.format(venue.rating.value)}/5 · ${numbers.format(venue.rating.count)} lượt`}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </main>
  );
}
