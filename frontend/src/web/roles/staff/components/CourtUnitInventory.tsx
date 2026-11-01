import { useMemo, useState } from 'react';
import {
  Compass,
  Expand,
  LayoutGrid,
  MapPin,
  Navigation,
  Plus,
  Ruler,
  Search,
  X,
} from 'lucide-react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import type {
  CourtFloorDraft,
  CourtFloorPlacement,
  PublishedListing,
  VenueCourt,
  VenueCourtSnapshot,
} from '@shared/types/marketplace';
import { resolveCourtUnitPhoto } from '@shared/data/courtServicesData';
import {
  buildVenueArchetypeDraft,
  courtDisplayName,
  describeCourtLocation,
  floorStatuses,
  VENUE_FLOOR_ARCHETYPES,
  type VenueFloorArchetype,
} from '@shared/components/court-floor/CourtFloorCanvas';
import { PillSelect } from '@shared/components/ui/FairwayControls';
import {
  AnimatedCounter,
  DASHBOARD_STAGGER_CONTAINER,
  DASHBOARD_STAGGER_ITEM,
  EXPO_EASE,
  ScrollReveal,
} from '@shared/components/ui/motionPrimitives';

interface CourtUnitInventoryProps {
  snapshot: VenueCourtSnapshot | null;
  listings: PublishedListing[];
  archetype?: VenueFloorArchetype;
  selectedCourtId?: string | null;
  inspectedCourtId?: string | null;
  onInspectCourtChange?: (courtId: string | null) => void;
  onSelectCourt: (court: VenueCourt) => void;
  onCreateGroup?: () => void;
  onOpenOrder?: (reservationId: string) => void;
}

export function CourtUnitInventory({
  snapshot,
  listings,
  archetype = 'PARALLEL_FACING',
  selectedCourtId = null,
  inspectedCourtId,
  onInspectCourtChange,
  onSelectCourt,
  onCreateGroup,
  onOpenOrder,
}: CourtUnitInventoryProps) {
  const prefersReduced = useReducedMotion();
  const [group, setGroup] = useState('ALL');
  const [filter, setFilter] = useState('ALL');
  const [search, setSearch] = useState('');
  const [internalInspectId, setInternalInspectId] = useState<string | null>(null);

  const activeInspectId = inspectedCourtId !== undefined ? inspectedCourtId : internalInspectId;
  const setInspectId = (next: string | null) => {
    setInternalInspectId(next);
    onInspectCourtChange?.(next);
  };

  const { groupNames, listingsByGroup, draftsByGroup, positions, bookingsByReservation, indexInGroupByUnitId } = useMemo(() => {
    const groupNames = new Map(snapshot?.courts.map((court) => [court.groupId, court.groupName]));
    const listingsByGroup = new Map(listings.map((listing) => [listing.groupId, listing]));
    const draftsByGroup = new Map<string, CourtFloorDraft>();
    const positions = new Map<string, { placement: CourtFloorPlacement; draft: CourtFloorDraft; hasSavedLayout: boolean }>();
    const indexInGroupByUnitId = new Map<string, number>();

    if (snapshot) {
      const courtsByGroup = new Map<string, VenueCourt[]>();
      for (const c of snapshot.courts) {
        const list = courtsByGroup.get(c.groupId) ?? [];
        indexInGroupByUnitId.set(c.id, list.length);
        list.push(c);
        courtsByGroup.set(c.groupId, list);
      }

      for (const [gId, groupCourts] of courtsByGroup) {
        const saved = snapshot.layouts.find((l) => l.groupId === gId);
        const byId = new Set(groupCourts.map((c) => c.id));
        const hasSavedLayout = Boolean(saved);
        const draft: CourtFloorDraft = saved
          ? { ...saved, placements: saved.placements.filter((p) => byId.has(p.unitId)) }
          : buildVenueArchetypeDraft(groupCourts, archetype);
        draftsByGroup.set(gId, draft);
        for (const p of draft.placements) {
          positions.set(p.unitId, { placement: p, draft, hasSavedLayout });
        }
      }
    }

    const bookingsByReservation = new Map(
      snapshot?.bookings.map((b) => [b.reservationId, b]) ?? []
    );

    return { groupNames, listingsByGroup, draftsByGroup, positions, bookingsByReservation, indexInGroupByUnitId };
  }, [snapshot, listings, archetype]);

  const query = search.trim().toLocaleLowerCase('vi');
  const courts = useMemo(() => {
    if (!snapshot) return [];
    return snapshot.courts.filter((court) => {
      const pos = positions.get(court.id)?.placement;
      const matchesGroup = group === 'ALL' || court.groupId === group;
      const matchesStatus = filter === 'ALL' || court.status === filter;
      const matchesQuery =
        `${court.unitNumber} ${court.groupName} ${pos?.label ?? courtDisplayName(court.unitNumber)}`
          .toLocaleLowerCase('vi')
          .includes(query);
      return matchesGroup && matchesStatus && matchesQuery;
    });
  }, [snapshot, group, filter, query, positions]);

  const summary = useMemo(() => {
    const all = snapshot?.courts ?? [];
    return {
      total: all.length,
      available: all.filter((c) => c.status === 'AVAILABLE').length,
      rented: all.filter((c) => c.status === 'RENTED').length,
      awaiting: all.filter((c) => c.status === 'AWAITING_CHECK_IN').length,
    };
  }, [snapshot]);

  const inspectedCourt = useMemo(
    () => (activeInspectId ? snapshot?.courts.find((c) => c.id === activeInspectId) ?? null : null),
    [activeInspectId, snapshot]
  );

  const inspectedMeta = useMemo(() => {
    if (!inspectedCourt) return null;
    const listing = listingsByGroup.get(inspectedCourt.groupId);
    const pos = positions.get(inspectedCourt.id);
    const draft = pos?.draft ?? draftsByGroup.get(inspectedCourt.groupId) ?? buildVenueArchetypeDraft([inspectedCourt], archetype);
    const location = describeCourtLocation(
      pos?.placement,
      draft.widthCm,
      draft.lengthCm,
      inspectedCourt.unitNumber,
      pos?.hasSavedLayout ? undefined : archetype
    );
    const order = inspectedCourt.reservationId
      ? bookingsByReservation.get(inspectedCourt.reservationId)
      : undefined;
    const unitIdx = indexInGroupByUnitId.get(inspectedCourt.id) ?? 0;
    return {
      court: inspectedCourt,
      listing,
      placement: pos?.placement,
      location,
      order,
      imageUrl: resolveCourtUnitPhoto(listing?.imageUrl, listing?.sportName, unitIdx),
      status: floorStatuses[inspectedCourt.status],
    };
  }, [inspectedCourt, listingsByGroup, positions, draftsByGroup, bookingsByReservation, archetype, indexInGroupByUnitId]);

  const activeArchetypeLabel = VENUE_FLOOR_ARCHETYPES.find((a) => a.id === archetype)?.label ?? 'Dãy mặt tiền';

  return (
    <>
      <ScrollReveal delay={0.05} yOffset={16}>
        <section
          id="danh-sach-cum-san"
          tabIndex={-1}
          aria-label="Danh sách mã số sân và ảnh thực tế"
          className="scroll-mt-24 rounded-[26px] border border-[#DCEAE7] bg-white p-5 shadow-[0_12px_40px_rgba(21,49,43,0.06)] sm:p-6"
        >
          <header className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-[#ECF7F2] px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wider text-[#145D4A]">
                <MapPin className="h-3 w-3" />
                Danh sách Mã số sân &amp; Ảnh Thực tế
              </span>
              <h2 className="mt-1.5 text-xl font-bold tracking-tight text-[#152938]">
                Tra cứu từng Mã sân ngoài Thực tế
              </h2>
              <p className="mt-0.5 text-xs text-neutral-600">
                Chọn bất kỳ thẻ nào để làm nổi bật đúng vị trí trên Mô hình Sân 3D phía trên.
              </p>
            </div>
            {onCreateGroup && (
              <button
                type="button"
                onClick={onCreateGroup}
                className="inline-flex min-h-10 cursor-pointer items-center gap-1.5 rounded-xl bg-[#16422C] px-3.5 text-xs font-semibold text-white transition hover:bg-[#23563C]"
              >
                <Plus size={15} aria-hidden="true" /> Thêm cụm sân
              </button>
            )}
          </header>

          {snapshot && (
            <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
              <div className="rounded-2xl border border-[#154C40] bg-gradient-to-br from-[#113A34] via-[#175046] to-[#237159] px-3.5 py-3 text-white">
                <span className="text-[11px] font-medium text-emerald-100/85">Tổng sân vật lý</span>
                <p className="mt-0.5 text-xl font-bold tabular-nums">
                  <AnimatedCounter value={summary.total} />
                </p>
              </div>
              <div className="rounded-2xl border border-[#DFECE9] bg-[#F5FAF9] px-3.5 py-3 text-[#153F37]">
                <span className="text-[11px] font-semibold">Trống lúc này</span>
                <p className="mt-0.5 text-xl font-bold tabular-nums">
                  <AnimatedCounter value={summary.available} />
                </p>
              </div>
              <div className="rounded-2xl border border-[#B2D1C5] bg-[#E8F4EF] px-3.5 py-3 text-[#145D4A]">
                <span className="text-[11px] font-semibold">Đang sử dụng</span>
                <p className="mt-0.5 text-xl font-bold tabular-nums">
                  <AnimatedCounter value={summary.rented} />
                </p>
              </div>
              <div className="rounded-2xl border border-[#F3DFC1] bg-[#FFF9F0] px-3.5 py-3 text-[#703606]">
                <span className="text-[11px] font-semibold">Đã đặt · Chờ khách</span>
                <p className="mt-0.5 text-xl font-bold tabular-nums">
                  <AnimatedCounter value={summary.awaiting} />
                </p>
              </div>
            </div>
          )}

          {snapshot && (
            <div className="mt-4 grid gap-2.5 border-t border-[#E6EFEC] pt-4 sm:grid-cols-3">
              <label className="relative block min-w-0">
                <Search size={15} aria-hidden="true" className="pointer-events-none absolute left-3.5 top-3 text-[#476458]" />
                <input
                  type="search"
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  aria-label="Tìm sân theo tên hoặc mã số"
                  placeholder="Tìm mã SAN_01, tên sân..."
                  className="min-h-10 w-full rounded-xl border border-[#D8E5DF] bg-[#F8FBF9] pl-10 pr-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-[#16422C] focus:bg-white focus:outline-none"
                />
              </label>
              <PillSelect
                variant="soft"
                ariaLabel="Lọc sân theo cụm"
                value={group}
                onChange={setGroup}
                options={[{ value: 'ALL', label: 'Tất cả cụm sân' }, ...[...groupNames].map(([value, label]) => ({ value, label }))]}
              />
              <PillSelect
                variant="soft"
                ariaLabel="Lọc theo trạng thái sân"
                value={filter}
                onChange={setFilter}
                options={[
                  { value: 'ALL', label: 'Tất cả trạng thái' },
                  ...Object.entries(floorStatuses).map(([value, item]) => ({ value, label: item.label })),
                ]}
              />
            </div>
          )}

          {snapshot && courts.length === 0 && (
            <p className="mt-6 rounded-2xl border border-dashed border-slate-200 py-8 text-center text-sm text-[#476458]">
              Không có mã sân nào phù hợp với bộ lọc hiện tại.
            </p>
          )}

          {courts.length > 0 && (
            <motion.ul
              variants={DASHBOARD_STAGGER_CONTAINER}
              initial={prefersReduced ? 'show' : 'hidden'}
              animate="show"
              className="mt-4 grid gap-4 md:grid-cols-2 xl:grid-cols-3"
            >
              {courts.map((court) => {
                const pos = positions.get(court.id);
                const draft = pos?.draft ?? draftsByGroup.get(court.groupId) ?? buildVenueArchetypeDraft([court], archetype);
                const listing = listingsByGroup.get(court.groupId);
                const status = floorStatuses[court.status];
                const isSelected = selectedCourtId === court.id;
                const unitIdx = indexInGroupByUnitId.get(court.id) ?? 0;
                const thumbUrl = resolveCourtUnitPhoto(listing?.imageUrl, listing?.sportName, unitIdx);
                const location = describeCourtLocation(
                  pos?.placement,
                  draft.widthCm,
                  draft.lengthCm,
                  court.unitNumber,
                  pos?.hasSavedLayout ? undefined : archetype
                );
                const activeOrder = court.reservationId
                  ? bookingsByReservation.get(court.reservationId)
                  : undefined;

                return (
                  <motion.li
                    key={court.id}
                    variants={DASHBOARD_STAGGER_ITEM}
                    className={`group flex flex-col overflow-hidden rounded-[22px] border bg-white transition-all hover:shadow-md ${
                      isSelected
                        ? 'border-[#16422C] ring-2 ring-[#16422C]/25 shadow-sm'
                        : 'border-[#DCEAE7]'
                    }`}
                  >
                    {/* Clean Full-Width Real Facility Photo Only */}
                    <button
                      type="button"
                      onClick={() => {
                        onSelectCourt(court);
                        setInspectId(court.id);
                      }}
                      className="relative h-40 w-full cursor-pointer overflow-hidden bg-[#132A26] text-left"
                      aria-label={`Xem ảnh và vị trí thực tế của ${court.unitNumber}`}
                    >
                      <img
                        src={thumbUrl}
                        alt={`${court.unitNumber} - ${court.groupName}`}
                        className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                      />
                      <span className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/15 to-transparent" />
                      <span className="absolute left-3 top-3 rounded-full bg-[#091D19]/90 px-3 py-1 text-xs font-extrabold tracking-wide text-[#E7F7D4] shadow-sm backdrop-blur-xs">
                        {court.unitNumber}
                      </span>
                      <span className={`absolute right-3 top-3 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold shadow-sm ${status.tile}`}>
                        {status.short}
                      </span>
                      <span className="absolute bottom-2.5 left-3 right-3 flex items-center justify-between gap-2 text-xs text-white">
                        <span className="truncate font-bold">
                          {pos?.placement.label ?? courtDisplayName(court.unitNumber)}
                        </span>
                        <span className="shrink-0 rounded-full bg-white/20 px-2 py-0.5 text-[10px] font-semibold backdrop-blur-xs">
                          {listing?.sportName ?? 'Mặt sân chuẩn'}
                        </span>
                      </span>
                    </button>

                    {/* Body: Cluster Name & Real-World Wayfinding Description */}
                    <div className="flex flex-1 flex-col justify-between space-y-3 p-4">
                      <div className="space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <span className="shrink-0 whitespace-nowrap rounded-md bg-[#EBF6F1] px-2.5 py-0.5 text-[11px] font-extrabold text-[#145D4A] tabular-nums">
                            {court.unitNumber}
                          </span>
                          <span className="truncate text-[11.5px] font-semibold text-[#526674]">
                            {court.groupName}
                          </span>
                        </div>
                        <div className="flex items-center gap-1.5 text-[10.5px] font-semibold text-[#3B594D]">
                          <span className="rounded-full border border-[#DCEAE7] bg-[#F4F9F7] px-2 py-0.5">
                            Kiểu sân tổng: {pos?.hasSavedLayout ? 'Sơ đồ đã lưu' : activeArchetypeLabel}
                          </span>
                        </div>

                        <div className="rounded-xl border border-[#E6EFEC] bg-[#FAFDFC] px-3 py-2 text-[11.5px] leading-relaxed text-[#355246] space-y-0.5">
                          <p className="flex items-center gap-1.5 font-bold text-[#15382A]">
                            <Compass aria-hidden="true" size={12.5} className="shrink-0 text-[#148162]" />
                            {location.zoneLabel}
                          </p>
                          <p className="text-[#476458]">
                            {location.wingLabel} · <span className="tabular-nums font-semibold">{location.dimensionsLabel}</span>
                          </p>
                          <p className="text-[11px] text-[#5D727E]">{location.landmarkLabel}</p>
                        </div>

                        {activeOrder && (
                          <div className="rounded-xl border border-[#DFECE7] bg-[#F1F8F5] px-3 py-1.5 text-[11px] text-[#15382A]">
                            Đang giữ ca: <strong>{activeOrder.customerName}</strong> ({activeOrder.slotLabel})
                          </div>
                        )}
                      </div>

                      <div className="flex items-center gap-2 pt-0.5">
                        <a
                          href="#so-do-cum-san"
                          onClick={() => onSelectCourt(court)}
                          className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-[#DCEAE7] bg-[#F7FAFA] px-2.5 py-2 text-[11.5px] font-bold text-[#16422C] transition hover:bg-[#EAF4EF]"
                        >
                          <LayoutGrid size={13} aria-hidden="true" />
                          Xem trên mô hình 3D
                        </a>
                        <button
                          type="button"
                          onClick={() => {
                            onSelectCourt(court);
                            setInspectId(court.id);
                          }}
                          className="inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-[#16422C] px-3 py-2 text-[11.5px] font-bold text-white transition hover:bg-[#23563C]"
                        >
                          <Expand size={13} aria-hidden="true" />
                          Chi tiết
                        </button>
                      </div>
                    </div>
                  </motion.li>
                );
              })}
            </motion.ul>
          )}
        </section>
      </ScrollReveal>

      {/* MODAL CHI TIẾT VỊ TRÍ THỰC TẾ & ẢNH SÂN */}
      <AnimatePresence>
        {inspectedMeta && (
          <motion.div
            key="court-location-modal"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-[#091814]/65 p-4 backdrop-blur-xs"
            onClick={() => setInspectId(null)}
          >
            <motion.div
              role="dialog"
              aria-modal="true"
              aria-labelledby="court-location-modal-title"
              initial={prefersReduced ? false : { opacity: 0, y: 18, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 12, scale: 0.98 }}
              transition={{ duration: 0.25, ease: EXPO_EASE }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-2xl overflow-hidden rounded-[28px] border border-[#DCEAE7] bg-white shadow-2xl"
            >
              <div className="flex items-center justify-between gap-3 bg-gradient-to-r from-[#0F2C23] via-[#16422C] to-[#1D543D] px-5 py-4 text-white sm:px-6">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded-full bg-[#E7F7D4] px-2.5 py-0.5 text-[11px] font-extrabold tracking-wide text-[#16422C]">
                      {inspectedMeta.court.unitNumber}
                    </span>
                    <span className="truncate text-xs font-medium text-emerald-100/90">
                      {inspectedMeta.court.groupName}
                    </span>
                  </div>
                  <h3 id="court-location-modal-title" className="mt-1 text-lg font-bold tracking-tight sm:text-xl">
                    {inspectedMeta.placement?.label ?? courtDisplayName(inspectedMeta.court.unitNumber)} · Ảnh &amp; Vị trí thực tế
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setInspectId(null)}
                  aria-label="Đóng hộp thoại chi tiết sân"
                  className="grid h-9 w-9 shrink-0 cursor-pointer place-items-center rounded-full bg-white/15 text-white transition hover:bg-white/25"
                >
                  <X size={18} />
                </button>
              </div>

              <div className="max-h-[82vh] overflow-y-auto p-5 sm:p-6 space-y-5">
                <div className="relative h-60 overflow-hidden rounded-2xl border border-[#DCEAE7] bg-[#132A26] sm:h-72">
                  <img
                    src={inspectedMeta.imageUrl}
                    alt={`${inspectedMeta.court.unitNumber} - ${inspectedMeta.court.groupName}`}
                    className="h-full w-full object-cover"
                  />
                  <span className={`absolute left-3 top-3 rounded-full border px-3 py-1 text-xs font-semibold shadow-sm ${inspectedMeta.status.tile}`}>
                    {inspectedMeta.status.label}
                  </span>
                  <span className="absolute bottom-3 left-3 rounded-full bg-black/75 px-3 py-1 text-xs font-bold text-[#E7F7D4] backdrop-blur-xs">
                    Mã số sân: {inspectedMeta.court.unitNumber}
                  </span>
                </div>

                <div className="grid gap-3 rounded-2xl border border-[#DCEAE7] bg-[#F7FBFA] p-4 sm:grid-cols-3">
                  <div className="space-y-1">
                    <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#145D4A]">
                      <Compass size={13} /> Phân khu thực tế
                    </span>
                    <p className="text-xs font-bold text-[#152938]">{inspectedMeta.location.zoneLabel}</p>
                    <p className="text-xs text-[#526674]">{inspectedMeta.location.wingLabel}</p>
                  </div>
                  <div className="space-y-1">
                    <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#145D4A]">
                      <Ruler size={13} /> Tọa độ &amp; Kích thước
                    </span>
                    <p className="text-xs font-bold tabular-nums text-[#152938]">
                      {inspectedMeta.location.dimensionsLabel}
                    </p>
                    <p className="text-xs text-[#526674]">{inspectedMeta.location.landmarkLabel}</p>
                  </div>
                  <div className="space-y-1">
                    <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#145D4A]">
                      <Navigation size={13} /> Hướng dẫn chỉ khách
                    </span>
                    <p className="text-xs leading-relaxed text-[#355246]">{inspectedMeta.location.directionsText}</p>
                  </div>
                </div>

                {inspectedMeta.order && (
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#DFECE7] bg-[#ECF7F2] px-4 py-3 text-xs">
                    <div>
                      <span className="font-semibold text-[#145D4A]">Đơn đang gắn với {inspectedMeta.court.unitNumber}: </span>
                      <strong className="text-[#152938]">{inspectedMeta.order.customerName}</strong>
                      <span className="text-[#476458]"> · {inspectedMeta.order.slotLabel}</span>
                    </div>
                    {onOpenOrder && (
                      <button
                        type="button"
                        onClick={() => {
                          const resId = inspectedMeta.order!.reservationId;
                          setInspectId(null);
                          onOpenOrder(resId);
                        }}
                        className="cursor-pointer rounded-xl bg-[#16422C] px-3 py-1.5 font-bold text-white transition hover:bg-[#23563C]"
                      >
                        Mở đơn &amp; Soát QR
                      </button>
                    )}
                  </div>
                )}

                <div className="flex flex-wrap justify-end gap-2 pt-1">
                  <a
                    href="#so-do-cum-san"
                    onClick={() => {
                      onSelectCourt(inspectedMeta.court);
                      setInspectId(null);
                    }}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-[#DCEAE7] px-4 py-2 text-xs font-bold text-[#16422C] hover:bg-[#F3F8F6]"
                  >
                    <LayoutGrid size={14} /> Định vị trên mô hình 3D
                  </a>
                  <button
                    type="button"
                    onClick={() => setInspectId(null)}
                    className="cursor-pointer rounded-xl bg-[#16422C] px-4 py-2 text-xs font-bold text-white hover:bg-[#23563C]"
                  >
                    Đóng
                  </button>
                </div>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
