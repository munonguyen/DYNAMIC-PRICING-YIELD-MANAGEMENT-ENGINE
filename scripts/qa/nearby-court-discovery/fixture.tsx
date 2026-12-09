import React, { useState } from 'react';
import { createRoot } from 'react-dom/client';
import i18n from '/src/shared/i18n';
import '/src/index.css';
import { MarketplaceExplorerSection } from '/src/web/roles/user/components/MarketplaceExplorerSection';

const params = new URLSearchParams(location.search);
await i18n.changeLanguage(params.get('lang') || 'vi');
const count = params.has('many') ? 110 : 4;
const pixel = 'data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg" width="640" height="320"%3E%3Crect width="640" height="320" fill="%23dbe8d5"/%3E%3Cpath d="M200 45h240v230H200zM200 160h240M320 45v230" fill="none" stroke="white" stroke-width="4"/%3E%3C/svg%3E';
const now = new Date(Date.now() + 3600_000).toISOString();
const listings = Array.from({ length: count }, (_, n) => ({
  groupId: `court-${n}`, groupCode: `QA-${n}`, groupName: `Sân Tennis ${n + 1}`,
  tenantId: `venue-${n}`, venueName: `Arena Riverside ${n + 1}`, venueAddress: `Đường Thể Thao ${n + 1}`,
  city: 'TP. Hồ Chí Minh', district: 'Bình Thạnh', sportCode: 'TENNIS', sportName: 'Tennis',
  basePrice: 180000, minPrice: 150000, maxPrice: 250000, depositPercent: 30, slotMinutes: 60,
  checkinMode: 'MANUAL', rentalMode: 'FIXED_SLOT', imageUrl: pixel, published: true,
  upcomingSlots: [{ slotStart: now, slotEnd: new Date(Date.now() + 7200_000).toISOString(), availableCourts: 2,
    totalCapacity: 3, currentDynamicPrice: 180000, timePeriod: 'EVENING' }],
  slotSummary: { openSlotCount: 6, maxAvailableCourts: 2, morningOpenCount: 0, afternoonOpenCount: 0,
    eveningOpenCount: 6, lowestUpcomingPrice: 180000 },
}));
const qa: any = { posts: [], gpsCalls: 0, geoMode: 'success', httpMode: 'success', options: null,
  pendingGeo: null, pendingHttp: null, slotsSelected: 0 };
(window as any).qa = qa;
Object.defineProperty(navigator, 'geolocation', { configurable: true, value: {
  getCurrentPosition(success: any, fail: any, options: any) {
    qa.gpsCalls++; qa.options = options;
    const resolve = () => {
      if (['denied', 'timeout', 'unavailable'].includes(qa.geoMode)) {
        fail({ code: qa.geoMode === 'denied' ? 1 : qa.geoMode === 'timeout' ? 3 : 2 }); return;
      }
      success({ coords: { latitude: 10.123456, longitude: 106.654321,
        accuracy: qa.geoMode === 'inaccurate' ? 5000 : 20 }, timestamp: Date.now() - (qa.geoMode === 'expired' ? 301_000 : 0) });
    };
    if (qa.geoMode === 'deferred') qa.pendingGeo = resolve;
    else setTimeout(resolve, 5);
  },
} });
const reply = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status,
  headers: { 'Content-Type': 'application/json' } });
window.fetch = async (input: any, init: any = {}) => {
  const url = new URL(String(input), location.origin);
  if (url.pathname === '/api/v1/search/courts/nearby') {
    const body = JSON.parse(init.body); qa.posts.push({ url: String(input), body, cache: init.cache, credentials: init.credentials });
    if (qa.httpMode === 'failure') return reply({}, 503);
    let rows = count > 100 ? listings : listings.slice(0, body.radiusKm >= 25 ? 3 : 2);
    if (body.q === 'none' || body.sport === 'FOOTBALL') rows = [];
    const allHits = rows.map((court, n) => ({ court: { ...court, playProfile: { groupId: court.groupId, sportCode: 'TENNIS', version: 0,
      configured: false, formatCodes: [], formats: [], simultaneousPlayerCounts: [] } },
      latitude: 10 + n * 0.0001, longitude: 106, distanceMeters: 400 + n * 20 }));
    const total = allHits.length;
    if (params.has('orphan')) allHits.push({ ...allHits[0], court: { ...allHits[0]?.court, groupId: 'orphan' } });
    const result = () => reply({ dataSource: 'POSTGRESQL_DB', queryLatencyMs: 2, totalHits: total + (params.has('orphan') ? 1 : 0),
      missingCoordinateHits: 1, limit: body.limit, offset: body.offset, hits: allHits.slice(body.offset, body.offset + body.limit) });
    if (qa.httpMode === 'deferred') { qa.httpMode = 'success'; return new Promise(resolve => { qa.pendingHttp = () => resolve(result()); }); }
    return result();
  }
  if (url.pathname === '/api/v1/search/courts') return reply({ dataSource: 'POSTGRESQL_DB', queryLatencyMs: 1, totalHits: 0, hits: [] });
  if (url.pathname.includes('/slots')) return reply([]);
  if (url.pathname.includes('/media') || url.pathname.includes('/reviews')) return reply([]);
  return reply({});
};
function Fixture() {
  const [sport, setSport] = useState('ALL');
  const [checkin, setCheckin] = useState('ALL');
  const [locationId, setLocationId] = useState('ALL');
  return <MarketplaceExplorerSection sports={[{ code: 'TENNIS', name: 'Tennis', id: 1 }, { code: 'FOOTBALL', name: 'Bóng đá', id: 2 }]} listings={listings as any}
    locations={[]} announcements={[]} selectedLocationId={locationId} onSelectLocationId={setLocationId}
    selectedSport={sport} onSelectSport={setSport} checkinFilter={checkin as any} onChangeCheckinFilter={setCheckin}
    onOpenAnnouncementsPage={() => {}} activeListing={null} activeSlotStart={null} activeQuote={null}
    quoteLoading={false} countdownLabel="" courtPicker={{} as any} onSelectSlot={() => { qa.slotsSelected++; }}
    onProceedToHold={() => {}} onOpenVenueChat={() => {}} />;
}
createRoot(document.getElementById('root')!).render(<Fixture />);
