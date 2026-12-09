import React, { useMemo } from 'react';
import { ExternalLink, MapPin, Navigation } from 'lucide-react';
import type { PublishedListing } from '@shared/types/marketplace';
import type { NearbyCourtHit } from '@shared/types/nearbyCourts';
import { formatNearbyDistance, mapsDirectionsUrl } from '@shared/api/nearbyCourtsApi';

interface NearbyProximityStripProps {
  hits: NearbyCourtHit[];
  listingsByGroupId: Map<string, PublishedListing>;
  english: boolean;
  onOpenListing: (listing: PublishedListing) => void;
}

interface VenueProximityCluster {
  key: string;
  venueName: string;
  address: string;
  latitude: number;
  longitude: number;
  minDistanceMeters: number;
  listings: PublishedListing[];
  hitCount: number;
}

/**
 * Groups nearby hits by venue/coordinates so players can compare the closest
 * physical complexes at a glance and jump straight to directions or court detail.
 */
export const NearbyProximityStrip: React.FC<NearbyProximityStripProps> = ({
  hits,
  listingsByGroupId,
  english,
  onOpenListing,
}) => {
  const clusters = useMemo(() => {
    const map = new Map<string, VenueProximityCluster>();
    for (const hit of hits) {
      const listing = listingsByGroupId.get(hit.court.groupId);
      const coordKey = `${hit.latitude.toFixed(5)},${hit.longitude.toFixed(5)}|${listing?.tenantId ?? hit.court.venueName}`;
      const existing = map.get(coordKey);
      if (existing) {
        existing.hitCount += 1;
        if (hit.distanceMeters < existing.minDistanceMeters) {
          existing.minDistanceMeters = hit.distanceMeters;
        }
        if (listing && !existing.listings.some((l) => l.groupId === listing.groupId)) {
          existing.listings.push(listing);
        }
      } else {
        map.set(coordKey, {
          key: coordKey,
          venueName: listing?.venueName || hit.court.venueName,
          address: listing?.venueAddress || hit.court.venueAddress,
          latitude: hit.latitude,
          longitude: hit.longitude,
          minDistanceMeters: hit.distanceMeters,
          listings: listing ? [listing] : [],
          hitCount: 1,
        });
      }
    }
    return Array.from(map.values())
      .sort((a, b) => a.minDistanceMeters - b.minDistanceMeters)
      .slice(0, 8);
  }, [hits, listingsByGroupId]);

  if (clusters.length === 0) return null;

  return (
    <div
      data-testid="nearby-venue-strip"
      className="rounded-2xl border border-[#16422C]/15 bg-[#F4F8F4]/80 p-3 sm:p-3.5 space-y-2.5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-1.5 font-semibold text-[#16422C]">
          <Navigation className="h-3.5 w-3.5 shrink-0" />
          <span>
            {english
              ? `Closest venues (${clusters.length})`
              : `Các cơ sở gần bạn nhất (${clusters.length})`}
          </span>
        </div>
        <span className="text-[11px] text-neutral-500">
          {english
            ? 'Grouped by venue coordinates · Tap for directions or court groups'
            : 'Nhóm theo tọa độ cơ sở · Chạm để xem sân hoặc mở chỉ đường'}
        </span>
      </div>

      <div className="flex gap-2.5 overflow-x-auto pb-1">
        {clusters.map((cluster, idx) => {
          const distanceLabel = formatNearbyDistance(cluster.minDistanceMeters, english);
          const primaryListing = cluster.listings[0];
          return (
            <div
              key={cluster.key}
              className="flex min-w-[230px] max-w-[260px] shrink-0 flex-col justify-between rounded-xl border border-neutral-200/90 bg-white p-3 shadow-2xs"
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1 rounded-full bg-[#E7F7D4] px-2 py-0.5 text-[10.5px] font-bold tabular-nums text-[#16422C]">
                    <MapPin className="h-3 w-3" />
                    #{idx + 1} · {distanceLabel}
                  </span>
                  <span className="text-[10.5px] font-medium text-neutral-500">
                    {english
                      ? `${cluster.hitCount} group${cluster.hitCount === 1 ? '' : 's'}`
                      : `${cluster.hitCount} cụm sân`}
                  </span>
                </div>
                <div className="mt-1.5 truncate text-xs font-bold text-[#0F172A]">
                  {cluster.venueName}
                </div>
                <div className="mt-0.5 truncate text-[11px] text-neutral-500">
                  {cluster.address}
                </div>
              </div>

              <div className="mt-2.5 flex items-center justify-between gap-2 border-t border-neutral-100 pt-2 text-[11px]">
                {primaryListing ? (
                  <button
                    type="button"
                    onClick={() => onOpenListing(primaryListing)}
                    className="cursor-pointer font-semibold text-[#16422C] hover:underline"
                  >
                    {english ? 'View courts' : 'Xem cụm sân'}
                  </button>
                ) : (
                  <span className="text-neutral-400">—</span>
                )}
                <a
                  href={mapsDirectionsUrl(cluster.latitude, cluster.longitude)}
                  target="_blank"
                  rel="noopener noreferrer"
                  referrerPolicy="no-referrer"
                  className="inline-flex items-center gap-1 font-semibold text-[#0E4F7E] hover:underline"
                >
                  {english ? 'Directions' : 'Chỉ đường'}
                  <ExternalLink className="h-3 w-3" />
                </a>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
