// Actual pagination hook/control and role components; all API responses are isolated fixtures.
import React, { useState } from 'react';
import { createRoot } from 'react-dom/client';
import '/src/index.css';
import i18n from '/src/shared/i18n';
import { usePaginatedQuery } from '/src/shared/hooks/usePaginatedQuery';
import { PaginationBar } from '/src/shared/components/ui/PaginationBar';
import { normalizePageResponse, buildPageTokens } from '/src/shared/types/pagination';
import { fetchPage, fetchPublishedListingsPage } from '/src/shared/api/paginationApi';
import { marketplaceApi as api } from '/src/shared/api/marketplaceApi';
import { AdminAccountManager } from '/src/web/roles/admin/components/AdminAccountManager';
import { MarketplaceExplorerSection } from '/src/web/roles/user/components/MarketplaceExplorerSection';
import { PayOsReviewPanel } from '/src/web/roles/accountant/components/PayOsReviewPanel';

const params = new URLSearchParams(location.search);
const mode = params.get('mode') || 'hook';
const qa = { requests: [] as any[], pending: [] as (() => void)[], total: Number(params.get('total') || 61), failure: false, slow: false, snapshots: [] as any[] };
(window as any).qa = qa;

function envelope(items: any[], page: number, size: number, total: number) {
  const totalPages = Math.ceil(total / size);
  return { items, page, size, totalElements: total, totalPages, hasNext: page + 1 < totalPages, hasPrevious: page > 0 };
}

api.getAccessToken = () => 'synthetic-fixture-only';
window.fetch = async (input, init) => {
  const url = new URL(String(input), location.origin);
  qa.requests.push({ path: url.pathname, query: Object.fromEntries(url.searchParams), cache: init?.cache });
  const page = Number(url.searchParams.get('page') || 0), size = Number(url.searchParams.get('size') || 20);
  if (url.pathname.endsWith('/qa/body')) {
    return { ok: true, json: () => new Promise((resolve, reject) => {
      const abort = () => reject(new DOMException('Aborted', 'AbortError'));
      init?.signal?.addEventListener('abort', abort, { once: true });
      if (init?.signal?.aborted) abort();
    }) } as Response;
  }
  if (url.pathname.endsWith('/listings/page')) {
    const rows = Array.from({ length: Math.max(0, Math.min(size, qa.total - page * size)) }, (_, i) => ({
      groupId: 'court-' + (page * size + i), groupCode: 'FIXTURE', groupName: 'Live Court ' + (page * size + i),
      tenantId: 'fixture-tenant', venueName: 'Fixture Venue', venueAddress: 'Fixture Address', sportCode: 'TENNIS', sportName: 'Tennis',
      basePrice: 200000, minPrice: 150000, maxPrice: 300000, depositPercent: 20, slotMinutes: 60,
      checkinMode: 'PIN_COUNTER', rentalMode: 'FIXED_SLOT', avgRating: 4.2, reviewCount: 7,
      upcomingSlots: [{slotStart: '2026-12-08T03:00:00Z', slotEnd: '2026-12-08T04:00:00Z',totalCapacity:3,availableCourts:2,currentDynamicPrice:210000}],
      slotSummary: {openSlotCount:1,morningOpenCount:1,afternoonOpenCount:0,eveningOpenCount:0,maxAvailableCourts:2,
        lowestOpenPrice:210000,nextSlotStart:'2026-12-08T03:00:00Z',nextSlotEnd:'2026-12-08T04:00:00Z',nextSlotAvailableCourts:2,nextSlotPrice:210000},
      galleryMedia: [],
    }));
    return new Response(JSON.stringify(envelope(rows, page, size, qa.total)), {headers:{'Content-Type':'application/json'}});
  }
  let total = qa.total;
  if (url.searchParams.get('q') === 'missing') total = 0;
  const items = Array.from({ length: Math.max(0, Math.min(size, total - page * size)) }, (_, index) => {
    const n = page * size + index;
    return mode === 'admin' ? { id: 'user-' + n, username: 'fixture_user_' + n, fullName: 'Fixture User ' + n,
      email: 'fixture' + n + '@test.invalid', phone: '', status: 'ACTIVE', failedLoginAttempts: 0,
      createdAt: '2026-01-01T00:00:00Z', roles: [{ roleCode: 'USER', scope: 'PLATFORM', tenantId: null }] }
      : { id: 'review-' + n, reservationId: null, orderCode: n, reference: 'FIXTURE-' + n,
        amount: 1000, reason: 'ADDITIONAL_TRANSFER', receivedAt: '2026-01-01T00:00:00Z' };
  });
  return new Response(JSON.stringify(envelope(items, page, size, total)), { headers: { 'Content-Type': 'application/json' } });
};

function Harness() {
  const [scope, setScope] = useState('A');
  const [q, setQ] = useState('');
  const query = usePaginatedQuery<any, { q: string }>({ scopeKey: scope, filters: { q }, fetcher: async args => {
    qa.requests.push({ scope, page: args.page, size: args.size, q: args.filters.q });
    const capturedScope = scope, capturedQ = args.filters.q;
    const result = () => {
      if (qa.failure) throw Error('Fixture network failure');
      const total = capturedQ === 'missing' ? 0 : qa.total;
      return envelope(Array.from({ length: Math.max(0, Math.min(args.size, total - args.page * args.size)) }, (_, i) => ({ id: capturedScope + '-' + (args.page * args.size + i) })), args.page, args.size, total);
    };
    if (qa.slow) return new Promise(resolve => qa.pending.push(() => resolve(result())));
    return result();
  }});
  qa.snapshots.push({ scope, q, rows: query.items.map(row => row.id) });
  return <main className="mx-auto max-w-4xl bg-white p-4">
    <h1>Pagination fixture</h1>
    <input aria-label="Filter" value={q} onChange={e => setQ(e.target.value)} />
    <button onClick={() => setScope(scope === 'A' ? 'B' : 'A')}>Switch scope</button>
    <button onClick={query.refresh}>Refresh fixture</button>
    <button onClick={() => query.handleRowsRemoved(1)}>Remove row</button>
    <div data-testid="state">{JSON.stringify({ page: query.page, size: query.size, total: query.totalElements, error: query.errorMessage, fetching: query.isFetching })}</div>
    <ul data-testid="rows">{query.items.map(row => <li key={row.id}>{row.id}</li>)}</ul>
    <PaginationBar page={query.page} size={query.size} totalElements={query.totalElements} totalPages={query.totalPages}
      itemCount={query.items.length} hasNext={query.hasNext} hasPrevious={query.hasPrevious} onPageChange={query.setPage}
      onSizeChange={query.setSize} loading={query.isFetching} error={query.errorMessage} onRetry={query.refresh} />
  </main>;
}

(window as any).qa.normalize = normalizePageResponse;
(window as any).qa.tokens = buildPageTokens;
(window as any).qa.fetchBody = async (timeout: boolean) => {
  const controller = new AbortController();
  if (!timeout) setTimeout(() => controller.abort(), 40);
  try { await fetchPage('/qa/body', { signal: controller.signal, timeoutMs: timeout ? 50 : 2000 }); return 'unexpected-success'; }
  catch (e) { return { name: (e as Error).name, status: (e as any).status, message: (e as Error).message }; }
};

(window as any).qa.fetchCatalogue = fetchPublishedListingsPage;

await i18n.changeLanguage(params.get('lang') || 'en');
createRoot(document.getElementById('root')!).render(mode === 'admin'
  ? <AdminAccountManager currentUsername="fixture-admin" isAdmin onRefresh={() => {}} onFlashToast={() => {}} />
  : mode === 'payos' ? <PayOsReviewPanel />
  : mode === 'catalogue' ? <MarketplaceExplorerSection sports={[]} listings={[]} locations={[]} announcements={[]}
      selectedLocationId="ALL" onSelectLocationId={() => {}} onOpenAnnouncementsPage={() => {}}
      selectedSport="ALL" onSelectSport={() => {}} checkinFilter="ALL" onChangeCheckinFilter={() => {}}
      activeListing={null} activeSlotStart={null} activeQuote={null} quoteLoading={false} countdownLabel=""
      onSelectSlot={() => {}} courtPicker={{} as any} onProceedToHold={() => {}} onOpenVenueChat={() => {}} />
  : <Harness />);
