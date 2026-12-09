import { useEffect, useRef, useState } from 'react';
import { searchNearbyCourts } from '@shared/api/nearbyCourtsApi';
import type { NearbyCourtSearchRequest, NearbyCourtSearchResponse } from '@shared/types/nearbyCourts';

type Filters = Omit<NearbyCourtSearchRequest, 'latitude' | 'longitude' | 'radiusKm' | 'limit' | 'offset'>;
export type NearbyError =
  | 'permission'
  | 'unavailable'
  | 'timeout'
  | 'unsupported'
  | 'insecure'
  | 'expired'
  | 'service_unavailable'
  | 'network';
interface Position { latitude: number; longitude: number; accuracy: number; capturedAt: number }

export const NEARBY_RADIUS_STEPS = [1, 3, 5, 10, 25, 50] as const;
const FRESH_FOR_MS = 5 * 60_000;

function classifyFetchError(err: unknown): NearbyError {
  if (err instanceof Error && /^NEARBY_HTTP_(404|502|503|504)$/.test(err.message)) {
    return 'service_unavailable';
  }
  return 'network';
}

/** A one-shot, opt-in position. No tracking, analytics, URL or persistent storage. */
export function useNearbyCourts(filters: Filters) {
  const [enabled, setEnabled] = useState(false);
  const [radiusKm, setRadiusKm] = useState(5);
  const [position, setPosition] = useState<Position | null>(null);
  const [phase, setPhase] = useState<'idle' | 'locating' | 'loading' | 'ready' | 'error'>('idle');
  const [error, setError] = useState<NearbyError | null>(null);
  const [data, setData] = useState<NearbyCourtSearchResponse | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [moreError, setMoreError] = useState(false);
  const [nextOffset, setNextOffset] = useState(0);
  const [dataKey, setDataKey] = useState('');
  const [remainingSeconds, setRemainingSeconds] = useState<number>(0);
  const sequence = useRef(0);
  const controller = useRef<AbortController | null>(null);
  const requestDeadline = useRef<number | null>(null);
  // Field order is stable at the call site. Changes trigger a new canonical server search.
  const filterKey = JSON.stringify(filters);
  const requestKey = `${filterKey}|${radiusKm}|${position?.capturedAt ?? ''}`;

  const cancel = () => {
    sequence.current += 1;
    controller.current?.abort();
    if (requestDeadline.current !== null) window.clearTimeout(requestDeadline.current);
    setLoadingMore(false);
    setMoreError(false);
  };
  const clear = () => {
    cancel(); setEnabled(false); setPosition(null); setData(null); setError(null); setPhase('idle'); setRemainingSeconds(0);
  };
  const scan = () => {
    cancel();
    const id = sequence.current;
    setEnabled(true); setPosition(null); setData(null); setError(null); setPhase('locating'); setRemainingSeconds(0);
    const fail = (reason: NearbyError) => {
      if (id !== sequence.current) return;
      setError(reason); setPhase('error');
    };
    if (!window.isSecureContext) { fail('insecure'); return; }
    if (!navigator.geolocation) { fail('unsupported'); return; }
    try {
      navigator.geolocation.getCurrentPosition((p) => {
        if (id !== sequence.current) return;
        const { latitude, longitude, accuracy } = p.coords;
        if (![latitude, longitude, accuracy, p.timestamp].every(Number.isFinite)
          || Math.abs(latitude) > 90 || Math.abs(longitude) > 180 || accuracy < 0) {
          fail('unavailable'); return;
        }
        if (Date.now() - p.timestamp >= FRESH_FOR_MS || p.timestamp > Date.now() + 60_000) {
          fail('expired'); return;
        }
        setPosition({ latitude, longitude, accuracy, capturedAt: p.timestamp });
        setRemainingSeconds(Math.max(0, Math.floor((p.timestamp + FRESH_FOR_MS - Date.now()) / 1000)));
      }, (e) => fail(e.code === 1 ? 'permission' : e.code === 3 ? 'timeout' : 'unavailable'), {
        enableHighAccuracy: true, timeout: 15_000, maximumAge: 0,
      });
    } catch { fail('unavailable'); }
  };

  useEffect(() => {
    if (!enabled || !position) return;
    if (Date.now() - position.capturedAt >= FRESH_FOR_MS) {
      sequence.current += 1; controller.current?.abort(); setData(null); setPosition(null); setError('expired'); setPhase('error'); return;
    }
    const id = ++sequence.current;
    const abort = new AbortController(); controller.current = abort;
    setData(null); setError(null); setMoreError(false); setLoadingMore(false); setPhase('loading');
    const timer = window.setTimeout(() => {
      requestDeadline.current = window.setTimeout(() => {
        if (id !== sequence.current) return;
        sequence.current += 1; abort.abort(); setData(null); setError('network'); setPhase('error');
      }, 15_000);
      searchNearbyCourts({ ...JSON.parse(filterKey), latitude: position.latitude, longitude: position.longitude,
        radiusKm, limit: 100, offset: 0 }, abort.signal)
        .then((response) => { if (id === sequence.current) { setData(response); setDataKey(requestKey); setNextOffset(response.offset + response.hits.length); setPhase('ready'); } })
        .catch((err) => { if (id === sequence.current && !abort.signal.aborted) { setError(classifyFetchError(err)); setPhase('error'); } })
        .finally(() => { if (id === sequence.current && requestDeadline.current !== null) window.clearTimeout(requestDeadline.current); });
    }, 220);
    return () => { abort.abort(); window.clearTimeout(timer); if (requestDeadline.current !== null) window.clearTimeout(requestDeadline.current); };
  }, [enabled, position, filterKey, radiusKm]);

  useEffect(() => {
    if (!position) return;
    const expireTimer = window.setTimeout(() => {
      sequence.current += 1; controller.current?.abort(); setData(null); setPosition(null);
      setLoadingMore(false); setRemainingSeconds(0); setError('expired'); setPhase('error');
    }, Math.max(0, position.capturedAt + FRESH_FOR_MS - Date.now()));
    const tickTimer = window.setInterval(() => {
      setRemainingSeconds(Math.max(0, Math.floor((position.capturedAt + FRESH_FOR_MS - Date.now()) / 1000)));
    }, 15_000);
    return () => {
      window.clearTimeout(expireTimer);
      window.clearInterval(tickTimer);
    };
  }, [position]);

  useEffect(() => () => { sequence.current += 1; controller.current?.abort(); if (requestDeadline.current !== null) window.clearTimeout(requestDeadline.current); }, []);

  const loadMore = async () => {
    if (!position || !data || dataKey !== requestKey || loadingMore || nextOffset >= data.totalHits) return;
    if (Date.now() - position.capturedAt >= FRESH_FOR_MS) {
      cancel(); setData(null); setPosition(null); setError('expired'); setPhase('error'); return;
    }
    const id = sequence.current;
    const abort = new AbortController(); controller.current = abort;
    setLoadingMore(true); setMoreError(false);
    const deadline = window.setTimeout(() => { if (id === sequence.current) { sequence.current += 1; abort.abort(); setMoreError(true); setLoadingMore(false); } }, 15_000);
    requestDeadline.current = deadline;
    try {
      const response = await searchNearbyCourts({ ...filters, latitude: position.latitude, longitude: position.longitude,
        radiusKm, limit: 100, offset: nextOffset }, abort.signal);
      if (id !== sequence.current) return;
      setNextOffset(response.hits.length === 0 ? response.totalHits : response.offset + response.hits.length);
      const unique = new Map(data.hits.map(hit => [hit.court.groupId, hit]));
      response.hits.forEach(hit => unique.set(hit.court.groupId, hit));
      setData({ ...response, offset: 0, hits: Array.from(unique.values()) });
    } catch { if (id === sequence.current && !abort.signal.aborted) setMoreError(true); }
    finally { window.clearTimeout(deadline); if (id === sequence.current) setLoadingMore(false); }
  };

  const nextLargerRadius = NEARBY_RADIUS_STEPS.find((step) => step > radiusKm) ?? null;

  return {
    hasMore: !!data && dataKey === requestKey && nextOffset < data.totalHits,
    enabled,
    radiusKm,
    setRadiusKm,
    nextLargerRadius,
    position,
    remainingSeconds,
    phase,
    error,
    data: dataKey === requestKey ? data : null,
    scan,
    clear,
    loadMore,
    loadingMore,
    moreError,
  };
}
