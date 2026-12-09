import { API_BASE_URL } from './apiClient';

export interface MobileNearbyCourtHit {
  court: {
    groupId: string;
    groupName: string;
    venueName: string;
    venueAddress: string;
  };
  latitude: number;
  longitude: number;
  distanceMeters: number;
}

export interface MobileNearbySearchRequest {
  latitude: number;
  longitude: number;
  radiusKm: number;
  q?: string;
  sport?: string;
  formatCode?: string;
  players?: number;
  limit?: number;
  offset?: number;
}

export interface MobileNearbySearchResponse {
  totalHits: number;
  missingCoordinateHits: number;
  limit: number;
  offset: number;
  hits: MobileNearbyCourtHit[];
}

export const MOBILE_NEARBY_RADIUS_STEPS = [1, 3, 5, 10, 25, 50] as const;

export function validCoordinates(latitude?: number | null, longitude?: number | null): boolean {
  return (
    typeof latitude === 'number' &&
    typeof longitude === 'number' &&
    Number.isFinite(latitude) &&
    latitude >= -90 &&
    latitude <= 90 &&
    Number.isFinite(longitude) &&
    longitude >= -180 &&
    longitude <= 180
  );
}

export function formatNearbyDistance(distanceMeters: number, isEn: boolean): string {
  if (!Number.isFinite(distanceMeters) || distanceMeters < 0) return '—';
  if (distanceMeters < 10) return '< 10 m';
  if (distanceMeters < 1000) return `${Math.round(distanceMeters / 10) * 10} m`;
  return `${(distanceMeters / 1000).toLocaleString(isEn ? 'en-US' : 'vi-VN', {
    maximumFractionDigits: 1,
  })} km`;
}

export function mapsDirectionsUrl(latitude: number, longitude: number): string {
  if (!validCoordinates(latitude, longitude)) throw new Error('NEARBY_INVALID_DESTINATION');
  const query = new URLSearchParams({ api: '1', destination: `${latitude},${longitude}` });
  return `https://www.google.com/maps/dir/?${query.toString()}`;
}

export async function searchNearbyCourtsMobile(
  request: MobileNearbySearchRequest,
  signal?: AbortSignal
): Promise<MobileNearbySearchResponse> {
  if (
    !validCoordinates(request.latitude, request.longitude) ||
    !Number.isFinite(request.radiusKm) ||
    request.radiusKm < 1 ||
    request.radiusKm > 50
  ) {
    throw new Error('NEARBY_INVALID_LOCATION');
  }
  const base = API_BASE_URL.replace(/\/+$/, '');
  const response = await fetch(`${base}/api/v1/search/courts/nearby`, {
    method: 'POST',
    credentials: 'omit',
    headers: { 'Content-Type': 'application/json' },
    cache: 'no-store',
    body: JSON.stringify(request),
    signal,
  });
  if (!response.ok) throw new Error(`NEARBY_HTTP_${response.status}`);
  const data = (await response.json()) as MobileNearbySearchResponse;
  if (
    !Array.isArray(data.hits) ||
    !Number.isFinite(data.totalHits) ||
    !Number.isFinite(data.missingCoordinateHits)
  ) {
    throw new Error('NEARBY_INVALID_RESPONSE');
  }
  return data;
}
