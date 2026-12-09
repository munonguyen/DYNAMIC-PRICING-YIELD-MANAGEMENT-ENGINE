import type { CourtPlayProfile } from './marketplace';

export interface NearbyCourtSearchRequest {
  latitude: number;
  longitude: number;
  radiusKm: number;
  q?: string;
  sport?: string;
  tenantId?: string;
  formatCode?: string;
  players?: number;
  rentalMode?: 'FIXED_SLOT' | 'METERED';
  limit?: number;
  offset?: number;
}

export interface NearbyCourtHit {
  court: {
    groupId: string;
    groupCode: string;
    groupName: string;
    tenantId: string;
    venueName: string;
    venueAddress: string;
    sportCode: string;
    sportName: string;
    basePrice: number;
    minPrice: number;
    maxPrice: number;
    depositPercent: number;
    slotMinutes: number;
    score: number;
    rentalMode: 'FIXED_SLOT' | 'METERED';
    playProfile: CourtPlayProfile;
  };
  latitude: number;
  longitude: number;
  distanceMeters: number;
}

export interface NearbyCourtSearchResponse {
  dataSource: string;
  queryLatencyMs: number;
  totalHits: number;
  /** Matching public groups without valid coordinates, across the catalogue, not inside the radius. */
  missingCoordinateHits: number;
  limit: number;
  offset: number;
  hits: NearbyCourtHit[];
}
