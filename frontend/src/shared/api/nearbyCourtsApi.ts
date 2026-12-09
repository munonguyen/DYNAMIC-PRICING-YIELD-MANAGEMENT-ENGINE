import type { NearbyCourtSearchRequest, NearbyCourtSearchResponse } from '../types/nearbyCourts';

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

export function formatNearbyDistance(distanceMeters: number, english: boolean): string {
  if (!Number.isFinite(distanceMeters) || distanceMeters < 0) return '—';
  if (distanceMeters < 10) return '< 10 m';
  if (distanceMeters < 1000) return `${Math.round(distanceMeters / 10) * 10} m`;
  return `${(distanceMeters / 1000).toLocaleString(english ? 'en-US' : 'vi-VN', {
    maximumFractionDigits: 1,
  })} km`;
}

export async function searchNearbyCourts(
  request: NearbyCourtSearchRequest,
  signal?: AbortSignal,
): Promise<NearbyCourtSearchResponse> {
  if (!validCoordinates(request.latitude, request.longitude)
    || !Number.isFinite(request.radiusKm) || request.radiusKm < 1 || request.radiusKm > 50) {
    throw new Error('NEARBY_INVALID_LOCATION');
  }
  const response = await fetch('/api/v1/search/courts/nearby', {
    method: 'POST',
    credentials: 'omit',
    headers: { 'Content-Type': 'application/json' },
    cache: 'no-store',
    referrerPolicy: 'no-referrer',
    body: JSON.stringify(request),
    signal,
  });
  // Intentionally fail closed: ordinary listings are never reported as nearby after an API error.
  if (!response.ok) throw new Error(`NEARBY_HTTP_${response.status}`);
  const data: NearbyCourtSearchResponse = await response.json();
  if (!Array.isArray(data.hits) || !Number.isFinite(data.totalHits)
    || !Number.isFinite(data.missingCoordinateHits)
    || data.hits.some(hit => !hit.court?.groupId || !validCoordinates(hit.latitude, hit.longitude)
      || !Number.isFinite(hit.distanceMeters) || hit.distanceMeters < 0)) {
    throw new Error('NEARBY_INVALID_RESPONSE');
  }
  return data;
}

/** Only the public venue destination is shared. Google Maps obtains an origin itself. */
export function mapsDirectionsUrl(latitude: number, longitude: number): string {
  if (!validCoordinates(latitude, longitude)) throw new Error('NEARBY_INVALID_DESTINATION');
  const query = new URLSearchParams({ api: '1', destination: `${latitude},${longitude}` });
  return `https://www.google.com/maps/dir/?${query}`;
}

/** Prefers verified venue coordinates; falls back to public venue name/address text query. */
export function mapsVenueDirectionsUrl(
  latitude?: number | null,
  longitude?: number | null,
  fallbackAddress?: string | null
): string | null {
  if (validCoordinates(latitude, longitude)) {
    return mapsDirectionsUrl(latitude as number, longitude as number);
  }
  const text = (fallbackAddress ?? '').trim();
  if (!text) return null;
  const query = new URLSearchParams({ api: '1', destination: text });
  return `https://www.google.com/maps/dir/?${query}`;
}
