import { useLayoutEffect, useRef, useState, type PointerEvent } from 'react';
import { Box, Grid2X2, Layers, Maximize, Minus, Move, Plus } from 'lucide-react';
import type { CourtFloorDraft, CourtFloorPlacement, CourtFloorUnit, FloorLandmark, VenueCourt } from '@shared/types/marketplace';
import { CourtMarkings } from './CourtMarkings';
import { findCourtSubtypeSpec } from './sportCourtSpecs';
import { rotatedRectRadius } from '../venue-floor/venueGeometry';
import './CourtFloorCanvas.css';

export const floorStatuses = {
  AVAILABLE: { label: 'Trống lúc này', short: 'Trống', tile: 'border-[#67A582] bg-[#E5F4E8] text-[#163F2D]', dot: 'bg-[#29734D]' },
  AWAITING_CHECK_IN: { label: 'Đã đặt · Chờ nhận sân', short: 'Đã đặt', tile: 'border-[#DCA953] bg-[#FFF1D4] text-[#55360D]', dot: 'bg-[#9B5B0B]' },
  RENTED: { label: 'Đang sử dụng', short: 'Đang dùng', tile: 'border-[#396A62] bg-[#1C554D] text-white', dot: 'bg-[#9DD7BB]' },
  PAYMENT_HOLD: { label: 'Giữ chỗ · Chờ thanh toán', short: 'Giữ chỗ', tile: 'border-[#78A3C1] bg-[#E5F1FA] text-[#143E5D]', dot: 'bg-[#35739E]' },
  UNAVAILABLE: { label: 'Tạm ngừng', short: 'Tạm ngừng', tile: 'border-[#ABB5B7] bg-[#E8ECEC] text-[#38464A]', dot: 'bg-[#68797E]' },
} satisfies Record<VenueCourt['status'], { label: string; short: string; tile: string; dot: string }>;

const metres = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 2 });
export function asMetres(cm: number) {
  return metres.format(cm / 100);
}

export function courtDisplayName(unitNumber: string) {
  return unitNumber.replace(/^SAN[_ -]?(\d+)$/i, 'Sân $1');
}

export type VenueFloorArchetype =
  | 'PARALLEL_FACING'
  | 'TWIN_AISLE'
  | 'SHOWCASE_CENTER'
  | 'L_SHAPED_COURTYARD'
  | 'AUTO_GRID';

export interface VenueFloorArchetypeMeta {
  id: VenueFloorArchetype;
  label: string;
  shortDesc: string;
  corridorHint?: { leftPct: number; topPct: number; widthPct: number; heightPct: number; label: string };
}

export const VENUE_FLOOR_ARCHETYPES: VenueFloorArchetypeMeta[] = [
  {
    id: 'PARALLEL_FACING',
    label: 'Dãy mặt tiền song song',
    shortDesc: 'Xếp thẳng hàng trước sảnh lễ tân, dễ quan sát trực diện',
    corridorHint: { leftPct: 4, topPct: 3, widthPct: 92, heightPct: 11, label: 'Hành lang đón khách mặt tiền' },
  },
  {
    id: 'TWIN_AISLE',
    label: '2 dãy hành lang giữa',
    shortDesc: 'Chia cánh Trái / Phải qua trục lối đi trung tâm',
    corridorHint: { leftPct: 43, topPct: 3, widthPct: 14, heightPct: 94, label: 'Trục hành lang giữa' },
  },
  {
    id: 'SHOWCASE_CENTER',
    label: 'Sân Trung Tâm VIP + phụ',
    shortDesc: 'Sân 01 nổi bật tại sảnh chính, các sân phụ bố trí phía sau',
    corridorHint: { leftPct: 8, topPct: 46, widthPct: 84, heightPct: 7, label: 'Lối ngăn khu VIP & sân phụ' },
  },
  {
    id: 'L_SHAPED_COURTYARD',
    label: 'Cụm chữ L · Sảnh góc',
    shortDesc: 'Kết hợp sân dọc & sân ngang ôm khoảng sảnh nghỉ / căng-tin',
    corridorHint: { leftPct: 58, topPct: 54, widthPct: 38, heightPct: 40, label: 'Khu sảnh nghỉ & Căng-tin góc' },
  },
  {
    id: 'AUTO_GRID',
    label: 'Lưới tiêu chuẩn đa khu',
    shortDesc: 'Chia ô cân đối toàn mặt bằng cho cụm nhiều sân',
  },
];

export interface CourtSpatialDescription {
  zoneLabel: string;
  wingLabel: string;
  landmarkLabel: string;
  dimensionsLabel: string;
  directionsText: string;
}

/** Computes a plain-Vietnamese physical location guide for a court from its floor coordinates and layout archetype. */
export function describeCourtLocation(
  placement: Pick<CourtFloorPlacement, 'xCm' | 'yCm' | 'widthCm' | 'lengthCm'> | undefined,
  draftWidthCm: number,
  draftLengthCm: number,
  unitNumber: string,
  archetype?: VenueFloorArchetype
): CourtSpatialDescription {
  if (!placement || draftWidthCm <= 0 || draftLengthCm <= 0) {
    return {
      zoneLabel: 'Khu vực chính',
      wingLabel: 'Đang chờ gắn tọa độ',
      landmarkLabel: 'Liên hệ quầy lễ tân để xác nhận vị trí thực tế',
      dimensionsLabel: 'Kích thước tiêu chuẩn',
      directionsText: `Sân mã ${unitNumber} thuộc khu vực chính của cụm sân. Có thể bật chỉnh sửa sơ đồ để ghim tọa độ chính xác trên mặt bằng.`,
    };
  }
  const centerXRatio = (placement.xCm + placement.widthCm / 2) / draftWidthCm;
  const centerYRatio = (placement.yCm + placement.lengthCm / 2) / draftLengthCm;
  const isFrontRow = placement.yCm <= 380;

  const zoneLabel =
    archetype === 'SHOWCASE_CENTER' && isFrontRow
      ? 'Khu VIP · Sân Trung Tâm Mặt Tiền'
      : archetype === 'TWIN_AISLE' && isFrontRow
        ? 'Khu A · Đầu hành lang trục giữa'
        : archetype === 'L_SHAPED_COURTYARD' && !isFrontRow
          ? 'Nhánh chữ L · Cạnh sảnh Căng-tin'
          : isFrontRow || centerYRatio < 0.34
            ? 'Khu A · Mặt tiền gần cửa vào & lễ tân'
            : centerYRatio < 0.68
              ? 'Khu B · Khu vực trung tâm nhà sân'
              : 'Khu C · Khu phía sau yên tĩnh';

  const wingLabel =
    archetype === 'TWIN_AISLE'
      ? centerXRatio < 0.5
        ? 'Cánh trái hành lang trung tâm'
        : 'Cánh phải hành lang trung tâm'
      : centerXRatio < 0.34
        ? 'Cánh trái (từ lối vào nhìn vào)'
        : centerXRatio < 0.68
          ? 'Trục giữa sảnh chính'
          : 'Cánh phải (từ lối vào nhìn vào)';

  const fromEntranceM = asMetres(placement.yCm);
  const fromLeftWallM = asMetres(placement.xCm);
  const landmarkLabel = `Cách lối vào ~${fromEntranceM}m · Cách mép trái ~${fromLeftWallM}m`;
  const dimensionsLabel = `${asMetres(placement.widthCm)} × ${asMetres(placement.lengthCm)} m`;
  const directionsText = `Từ quầy lễ tân/cổng chính đi thẳng vào khoảng ${fromEntranceM}m, hướng về ${wingLabel.toLowerCase()} sẽ thấy biển mã ${unitNumber}.`;

  return { zoneLabel, wingLabel, landmarkLabel, dimensionsLabel, directionsText };
}

export function arrangeCourts(units: CourtFloorUnit[], widthCm: number, lengthCm: number, columns: number): CourtFloorPlacement[] {
  const rows = Math.max(1, Math.ceil(units.length / columns));
  const cellWidth = Math.floor(widthCm / columns);
  const cellLength = Math.floor(lengthCm / rows);
  const spacing = Math.min(100, Math.floor(Math.min(cellWidth, cellLength) / 8));
  return units.map((unit, index) => ({
    unitId: unit.id,
    label: courtDisplayName(unit.unitNumber),
    xCm: (index % columns) * cellWidth + spacing,
    yCm: Math.floor(index / columns) * cellLength + spacing,
    widthCm: cellWidth - 2 * spacing,
    lengthCm: cellLength - 2 * spacing,
  }));
}

export function suggestedColumns(courtCount: number) {
  return Math.max(1, Math.min(courtCount, Math.ceil(Math.sqrt(courtCount * 1.45))));
}

export function suggestedFloor(units: CourtFloorUnit[]): CourtFloorDraft {
  const columns = suggestedColumns(units.length);
  const rows = Math.max(1, Math.ceil(units.length / columns));
  const widthCm = Math.min(50_000, columns * 900);
  const lengthCm = Math.min(50_000, rows * 1500);
  return { widthCm, lengthCm, version: 0, placements: arrangeCourts(units, widthCm, lengthCm, columns) };
}

/** Generates distinct, non-overlapping floor layouts for each architectural master venue archetype. */
export function buildVenueArchetypeDraft(units: CourtFloorUnit[], archetype: VenueFloorArchetype): CourtFloorDraft {
  const n = units.length;
  if (n === 0 || archetype === 'AUTO_GRID') return suggestedFloor(units);

  if (archetype === 'PARALLEL_FACING') {
    const cols = Math.max(1, Math.min(5, n));
    const rows = Math.ceil(n / cols);
    const widthCm = Math.min(50_000, Math.max(1800, cols * 900));
    const frontLobbyCm = 280;
    const rowStepCm = 1400;
    const lengthCm = Math.min(50_000, frontLobbyCm + rows * rowStepCm);
    const cellW = Math.floor(widthCm / cols);
    const padX = Math.min(110, Math.floor(cellW / 8));
    return {
      widthCm,
      lengthCm,
      version: 0,
      placements: units.map((u, i) => {
        const col = i % cols;
        const row = Math.floor(i / cols);
        return {
          unitId: u.id,
          label: courtDisplayName(u.unitNumber),
          xCm: col * cellW + padX,
          yCm: frontLobbyCm + row * rowStepCm + 80,
          widthCm: cellW - 2 * padX,
          lengthCm: rowStepCm - 200,
        };
      }),
    };
  }

  if (archetype === 'TWIN_AISLE') {
    const perSideCols = n <= 4 ? 1 : 2;
    const totalCols = perSideCols * 2;
    const rows = Math.max(1, Math.ceil(n / totalCols));
    const aisleCm = 340;
    const sideWidthCm = perSideCols * 850;
    const widthCm = Math.min(50_000, sideWidthCm * 2 + aisleCm);
    const lengthCm = Math.min(50_000, Math.max(1700, rows * 1450));
    const colW = Math.floor(sideWidthCm / perSideCols);
    const rowH = Math.floor(lengthCm / rows);
    const padX = 90;
    const padY = 110;
    return {
      widthCm,
      lengthCm,
      version: 0,
      placements: units.map((u, i) => {
        const pairIdx = i % totalCols;
        const row = Math.floor(i / totalCols);
        const isRight = pairIdx % 2 === 1;
        const wingCol = Math.floor(pairIdx / 2);
        const baseX = isRight ? sideWidthCm + aisleCm : 0;
        return {
          unitId: u.id,
          label: courtDisplayName(u.unitNumber),
          xCm: baseX + wingCol * colW + padX,
          yCm: row * rowH + padY,
          widthCm: colW - 2 * padX,
          lengthCm: rowH - 2 * padY,
        };
      }),
    };
  }

  if (archetype === 'SHOWCASE_CENTER') {
    if (n === 1) {
      return {
        widthCm: 1800,
        lengthCm: 1700,
        version: 0,
        placements: [{
          unitId: units[0].id,
          label: `${courtDisplayName(units[0].unitNumber)} · VIP`,
          xCm: 350,
          yCm: 160,
          widthCm: 1100,
          lengthCm: 1360,
        }],
      };
    }
    const rest = units.slice(1);
    const restCols = Math.max(1, Math.min(4, rest.length));
    const restRows = Math.ceil(rest.length / restCols);
    const widthCm = Math.min(50_000, Math.max(2000, restCols * 880));
    const vipHeightCm = 1520;
    const restRowH = 1360;
    const lengthCm = Math.min(50_000, vipHeightCm + 180 + restRows * restRowH);
    const vipW = Math.min(1220, Math.floor(widthCm * 0.56));
    const vipPlacement: CourtFloorPlacement = {
      unitId: units[0].id,
      label: `${courtDisplayName(units[0].unitNumber)} · Trung tâm`,
      xCm: Math.floor((widthCm - vipW) / 2),
      yCm: 120,
      widthCm: vipW,
      lengthCm: 1260,
    };
    const restColW = Math.floor(widthCm / restCols);
    const padX = Math.min(100, Math.floor(restColW / 8));
    return {
      widthCm,
      lengthCm,
      version: 0,
      placements: [
        vipPlacement,
        ...rest.map((u, i) => {
          const col = i % restCols;
          const row = Math.floor(i / restCols);
          return {
            unitId: u.id,
            label: courtDisplayName(u.unitNumber),
            xCm: col * restColW + padX,
            yCm: vipHeightCm + 180 + row * restRowH + 80,
            widthCm: restColW - 2 * padX,
            lengthCm: restRowH - 180,
          };
        }),
      ],
    };
  }

  const topCount = Math.max(1, Math.ceil(n * 0.55));
  const stemCount = n - topCount;
  const topWidth = Math.max(2000, topCount * 880);
  const widthCm = Math.min(50_000, topWidth);
  const topHeightCm = 1480;
  const stemRowH = 820;
  const lengthCm = Math.min(50_000, stemCount > 0 ? topHeightCm + stemCount * stemRowH + 140 : topHeightCm + 400);
  const topCellW = Math.floor(widthCm / topCount);
  const topPad = Math.min(100, Math.floor(topCellW / 8));
  const placements: CourtFloorPlacement[] = units.slice(0, topCount).map((u, i) => ({
    unitId: u.id,
    label: courtDisplayName(u.unitNumber),
    xCm: i * topCellW + topPad,
    yCm: 120,
    widthCm: topCellW - 2 * topPad,
    lengthCm: 1240,
  }));
  const stemW = Math.min(1300, Math.floor(widthCm * 0.52));
  for (let idx = 0; idx < stemCount; idx++) {
    const u = units[topCount + idx];
    placements.push({
      unitId: u.id,
      label: courtDisplayName(u.unitNumber),
      xCm: 120,
      yCm: topHeightCm + 60 + idx * stemRowH,
      widthCm: stemW,
      lengthCm: stemRowH - 140,
    });
  }
  return { widthCm, lengthCm, version: 0, placements };
}

interface CourtFloorCanvasProps {
  draft: CourtFloorDraft;
  selectedId: string | null;
  onSelect: (id: string) => void;
  statuses?: Map<string, VenueCourt['status']>;
  unitCodes?: ReadonlyMap<string, string>;
  dimmedIds?: Set<string>;
  disabledIds?: ReadonlySet<string>;
  statusLabels?: ReadonlyMap<string, { label: string; short: string }>;
  schematic?: boolean;
  sportCode?: string;
  sportName?: string;
  archetype?: VenueFloorArchetype;
  defaultView?: '3d' | 'iso' | '2d';
  showViewToggle?: boolean;
  compact?: boolean;
  onMove?: (id: string, xCm: number, yCm: number) => void;
  snapGridCm?: number;
  invalidUnitIds?: ReadonlySet<string>;
  maintenanceIds?: ReadonlySet<string>;
  selectedLandmarkId?: string | null;
  onSelectLandmark?: (id: string) => void;
  onMoveLandmark?: (id: string, xCm: number, yCm: number) => void;
}

const zoomLevels = [1, 1.25, 1.6, 2, 2.5];
const toolbarButton = 'grid h-8 w-8 shrink-0 place-items-center rounded-md text-[#E6F6EE] hover:bg-white/15 focus-visible:outline-[#81CDB2] disabled:opacity-35';

function drawingStep(range: number) {
  const target = range / 4.5;
  const magnitude = 10 ** Math.floor(Math.log10(target));
  const steps = [1, 2, 5, 10].map(step => step * magnitude);
  return steps.reduce((closest, step) => Math.abs(step - target) < Math.abs(closest - target) ? step : closest);
}

function DrawingRuler({ range, step, axis }: { range: number; step: number; axis: 'x' | 'y' }) {
  const steps = Array.from({ length: Math.floor(range / step) + 1 }, (_, index) => index * step);
  return (
    <div aria-hidden="true" className={`pointer-events-none relative select-none text-[9px] font-semibold tabular-nums text-[#BFDBCE]
      ${axis === 'x' ? 'mb-1.5 h-5 border-b border-[#799D8B]/55' : 'mr-1.5 w-7 border-r border-[#799D8B]/55'}`}>
      {steps.map(value => (
        <span key={value} style={axis === 'x' ? { left: `${value / range * 100}%` } : { top: `${value / range * 100}%` }}
          className={`absolute ${axis === 'x' ? 'bottom-0 -translate-x-1/2 pb-1' : 'right-0 -translate-y-1/2 pr-1.5'}`}>
          {asMetres(value)}
          <span className={`absolute bg-[#799D8B] ${axis === 'x' ? 'bottom-0 left-1/2 h-[3px] w-px' : 'right-0 top-1/2 h-px w-[3px]'}`} />
        </span>
      ))}
    </div>
  );
}

export function CourtFloorCanvas({
  draft,
  selectedId,
  onSelect,
  statuses,
  unitCodes,
  dimmedIds,
  disabledIds,
  statusLabels,
  schematic,
  sportCode,
  sportName,
  archetype,
  defaultView = '2d',
  showViewToggle = false,
  compact = false,
  onMove,
  snapGridCm = 10,
  invalidUnitIds,
  maintenanceIds,
  selectedLandmarkId,
  onSelectLandmark,
  onMoveLandmark,
}: CourtFloorCanvasProps) {
  const effectiveArchetype = (archetype ?? (draft.archetype as VenueFloorArchetype | undefined));
  const activeArchetypeMeta = effectiveArchetype
    ? VENUE_FLOOR_ARCHETYPES.find((a) => a.id === effectiveArchetype)
    : undefined;
  const board = useRef<HTMLDivElement>(null);
  const viewport = useRef<HTMLDivElement>(null);
  const zoomAnchor = useRef<{ x: number; y: number } | null>(null);
  const drag = useRef<{ id: string; pointerId: number; x: number; y: number; initial: CourtFloorPlacement } | null>(null);
  const landmarkDrag = useRef<{ id: string; pointerId: number; x: number; y: number; initial: FloorLandmark } | null>(null);
  const [zoomIndex, setZoomIndex] = useState(0);
  const [viewMode, setViewMode] = useState<'3d' | 'iso' | '2d'>(onMove ? '2d' : defaultView);
  const effectiveView = onMove ? '2d' : viewMode;
  const zoom = zoomLevels[zoomIndex];
  const aspect = draft.widthCm / draft.lengthCm;
  const xStep = drawingStep(draft.widthCm);
  const yStep = drawingStep(draft.lengthCm);
  const scaleCm = Math.min(xStep, yStep);

  const changeZoom = (next: number) => {
    if (next === zoomIndex || !viewport.current || !board.current) return;
    const frame = viewport.current.getBoundingClientRect();
    const bounds = board.current.getBoundingClientRect();
    zoomAnchor.current = {
      x: Math.max(0, Math.min(1, (frame.left + frame.width / 2 - bounds.left) / bounds.width)),
      y: Math.max(0, Math.min(1, (frame.top + frame.height / 2 - bounds.top) / bounds.height)),
    };
    setZoomIndex(next);
  };

  useLayoutEffect(() => {
    const anchor = zoomAnchor.current;
    const frame = viewport.current;
    const bounds = board.current?.getBoundingClientRect();
    if (!anchor || !frame || !bounds) return;
    if (zoomIndex === 0) {
      frame.scrollTo(0, 0);
    } else {
      const rect = frame.getBoundingClientRect();
      frame.scrollLeft += bounds.left + bounds.width * anchor.x - rect.left - frame.clientWidth / 2;
      frame.scrollTop += bounds.top + bounds.height * anchor.y - rect.top - frame.clientHeight / 2;
    }
    zoomAnchor.current = null;
  }, [zoomIndex]);

  const move = (event: PointerEvent<HTMLButtonElement>) => {
    const origin = drag.current;
    const rect = board.current?.getBoundingClientRect();
    if (!onMove || !origin || !rect || event.pointerId !== origin.pointerId) return;
    const step = Math.max(10, snapGridCm);
    const rawX = origin.initial.xCm + ((event.clientX - origin.x) / rect.width) * draft.widthCm;
    const rawY = origin.initial.yCm + ((event.clientY - origin.y) / rect.height) * draft.lengthCm;
    const snappedX = Math.round(rawX / step) * step;
    const snappedY = Math.round(rawY / step) * step;
    const rot = origin.initial.rotationDeg ?? 0;
    const [rx, ry] = rotatedRectRadius({
      xCm: 0,
      yCm: 0,
      widthCm: origin.initial.widthCm,
      lengthCm: origin.initial.lengthCm,
      rotationDeg: rot,
    });
    const minX = Math.round(rx - origin.initial.widthCm / 2);
    const maxX = Math.round(draft.widthCm - rx - origin.initial.widthCm / 2);
    const minY = Math.round(ry - origin.initial.lengthCm / 2);
    const maxY = Math.round(draft.lengthCm - ry - origin.initial.lengthCm / 2);
    onMove(
      origin.id,
      Math.max(minX, Math.min(maxX, snappedX)),
      Math.max(minY, Math.min(maxY, snappedY))
    );
  };

  const moveLandmark = (event: PointerEvent<HTMLButtonElement>) => {
    const origin = landmarkDrag.current;
    const rect = board.current?.getBoundingClientRect();
    if (!onMoveLandmark || !origin || !rect || event.pointerId !== origin.pointerId) return;
    const step = Math.max(10, snapGridCm);
    const rawX = origin.initial.xCm + ((event.clientX - origin.x) / rect.width) * draft.widthCm;
    const rawY = origin.initial.yCm + ((event.clientY - origin.y) / rect.height) * draft.lengthCm;
    const snappedX = Math.round(rawX / step) * step;
    const snappedY = Math.round(rawY / step) * step;
    onMoveLandmark(origin.id,
      Math.max(0, Math.min(draft.widthCm - origin.initial.widthCm, snappedX)),
      Math.max(0, Math.min(draft.lengthCm - origin.initial.lengthCm, snappedY)));
  };

  const landmarks = draft.landmarks ?? [];

  return (
    <div className={`court-drawing min-w-0 ${compact ? 'court-drawing--compact' : ''}`}>
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 border-b border-white/15 px-3.5 py-2 sm:px-4">
        <div className="flex min-w-0 items-center gap-2 text-xs font-bold">
          <Box size={14} aria-hidden="true" className="shrink-0 text-[#E7F7D4]" />
          <span>{effectiveView === '2d' ? 'Mặt bằng 2D' : compact ? 'Sơ đồ Sân 3D' : 'Mô hình Sân 3D Tổng thể'}</span>
          {sportName && <span className="truncate border-l border-white/20 pl-2 font-medium text-[#A9CABB]">{sportName}</span>}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {showViewToggle && !onMove && (
            <div role="group" aria-label="Chọn góc nhìn mô hình" className="flex items-center gap-0.5 rounded-lg border border-white/14 bg-[#0C211D] p-0.5 text-[11px] font-semibold">
              {([
                { id: '3d', label: '3D Phối cảnh', Icon: Box },
                { id: 'iso', label: '3D Nghiêng', Icon: Layers },
                { id: '2d', label: '2D Phẳng', Icon: Grid2X2 },
              ] as const).map(({ id, label, Icon }) => {
                const active = effectiveView === id;
                return (
                  <button
                    key={id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setViewMode(id)}
                    className={`inline-flex cursor-pointer items-center gap-1 rounded-md px-2 py-1 transition ${
                      active ? 'bg-[#1C554D] text-[#E7F7D4] shadow-2xs' : 'text-[#A9CABB] hover:text-white'
                    }`}
                  >
                    <Icon size={12} aria-hidden="true" />
                    <span className="hidden sm:inline">{label}</span>
                  </button>
                );
              })}
            </div>
          )}
          <div role="group" aria-label="Điều chỉnh độ phóng sơ đồ" className="flex items-center gap-0.5 rounded-lg border border-white/14 bg-[#0C211D] p-0.5">
            <button type="button" aria-label="Thu nhỏ sơ đồ" title="Thu nhỏ" disabled={zoomIndex === 0}
              className={toolbarButton} onClick={() => changeZoom(zoomIndex - 1)}><Minus aria-hidden="true" size={15} /></button>
            <output aria-label="Độ phóng sơ đồ" className="min-w-9 text-center text-xs font-semibold tabular-nums">{Math.round(zoom * 100)}%</output>
            <button type="button" aria-label="Phóng to sơ đồ" title="Phóng to" disabled={zoomIndex === zoomLevels.length - 1}
              className={toolbarButton} onClick={() => changeZoom(zoomIndex + 1)}><Plus aria-hidden="true" size={15} /></button>
            <span aria-hidden="true" className="mx-0.5 h-4 w-px bg-white/16" />
            <button type="button" aria-label="Vừa khung sơ đồ" title="Vừa khung" disabled={zoomIndex === 0}
              className={toolbarButton} onClick={() => changeZoom(0)}><Maximize aria-hidden="true" size={14} /></button>
          </div>
        </div>
      </div>
      <div ref={viewport} role="region" aria-label="Khung cuộn sơ đồ" data-zoomed={zoomIndex > 0} tabIndex={zoomIndex > 0 ? 0 : undefined}
        className={`court-drawing-viewport overflow-auto focus-visible:outline-[#81CDB2] ${
          compact
            ? 'max-h-[min(46vh,420px)] px-3 py-3 sm:px-6 sm:py-4'
            : 'max-h-[min(56vh,540px)] px-3 py-4 sm:max-h-[min(68vh,650px)] sm:px-6 sm:py-6'
        }`}>
        {/* Entrance Pavilion Banner */}
        <div className={`${compact ? 'mb-2' : 'mb-3'} flex items-center justify-center gap-2 text-[10px] font-bold uppercase tracking-widest text-[#9DCEBA]`}>
          <span className="h-px flex-1 bg-white/15" />
          <span className="inline-flex items-center gap-1.5 rounded-full border border-[#6BB294]/50 bg-[#0D241F]/90 px-3.5 py-1 text-[#E7F7D4] shadow-sm">
            ↓ Lối vào chính · Quầy Lễ Tân &amp; Soát QR (Khu A ở gần đây)
          </span>
          <span className="h-px flex-1 bg-white/15" />
        </div>
        <div className="court-drawing-stage py-2 sm:py-4" data-view={effectiveView}>
        <div className="court-drawing-3d-wrapper mx-auto grid grid-cols-[auto_minmax(0,1fr)]" style={{
          width: `min(${100 * zoom}%, calc(var(--drawing-fit-height) * ${aspect * zoom} + ${schematic || effectiveView !== '2d' ? 0 : 34 * zoom}px))`,
        }}>
          {!schematic && effectiveView === '2d' && <>
            <span aria-hidden="true" className="text-[9px] font-bold text-[#9AB9AA]">m</span>
            <DrawingRuler range={draft.widthCm} step={xStep} axis="x" />
            <DrawingRuler range={draft.lengthCm} step={yStep} axis="y" />
          </>}
          <div ref={board} role="group" aria-label="Mặt bằng các sân" data-sport={sportCode} style={{
            aspectRatio: aspect,
            backgroundSize: `${xStep / draft.widthCm * 100}% 100%, 100% ${yStep / draft.lengthCm * 100}%, ${xStep / draft.widthCm * 20}% 100%, 100% ${yStep / draft.lengthCm * 20}%`,
          }} className={`court-drawing-board ${schematic || effectiveView !== '2d' ? 'col-span-2' : ''}`}>
            {/* Architectural 3D Floor Zones */}
            <div aria-hidden="true" className="court-zone-band top-0 h-[34%]">
              <span className="court-zone-tag">Khu A · Gần lễ tân</span>
            </div>
            <div aria-hidden="true" className="court-zone-band top-[34%] h-[34%]">
              <span className="court-zone-tag">Khu B · Trung tâm</span>
            </div>
            <div aria-hidden="true" className="court-zone-band top-[68%] h-[32%] border-b-0">
              <span className="court-zone-tag">Khu C · Cuối sảnh</span>
            </div>
            {landmarks.length === 0 && activeArchetypeMeta?.corridorHint && (
              <div
                aria-hidden="true"
                className="court-corridor-guide"
                style={{
                  left: `${activeArchetypeMeta.corridorHint.leftPct}%`,
                  top: `${activeArchetypeMeta.corridorHint.topPct}%`,
                  width: `${activeArchetypeMeta.corridorHint.widthPct}%`,
                  height: `${activeArchetypeMeta.corridorHint.heightPct}%`,
                }}
              >
                {activeArchetypeMeta.corridorHint.label}
              </div>
            )}
            {landmarks.map((lm) => {
              const isSelectedLm = selectedLandmarkId === lm.id;
              return onMoveLandmark ? (
                <button
                  key={lm.id}
                  type="button"
                  data-kind={lm.type}
                  onClick={() => onSelectLandmark?.(lm.id)}
                  onPointerDown={(event) => {
                    if (event.button !== 0) return;
                    onSelectLandmark?.(lm.id);
                    landmarkDrag.current = { id: lm.id, pointerId: event.pointerId, x: event.clientX, y: event.clientY, initial: lm };
                    event.currentTarget.setPointerCapture(event.pointerId);
                  }}
                  onPointerMove={moveLandmark}
                  onPointerUp={() => { landmarkDrag.current = null; }}
                  onLostPointerCapture={() => { landmarkDrag.current = null; }}
                  style={{
                    left: `${lm.xCm / draft.widthCm * 100}%`,
                    top: `${lm.yCm / draft.lengthCm * 100}%`,
                    width: `${lm.widthCm / draft.widthCm * 100}%`,
                    height: `${lm.lengthCm / draft.lengthCm * 100}%`,
                  }}
                  className={`court-landmark-tile touch-none cursor-grab active:cursor-grabbing ${isSelectedLm ? 'ring-2 ring-[#E7F7D4]' : ''}`}
                >
                  <span className="truncate max-w-full">{lm.label}</span>
                </button>
              ) : (
                <div
                  key={lm.id}
                  data-kind={lm.type}
                  style={{
                    left: `${lm.xCm / draft.widthCm * 100}%`,
                    top: `${lm.yCm / draft.lengthCm * 100}%`,
                    width: `${lm.widthCm / draft.widthCm * 100}%`,
                    height: `${lm.lengthCm / draft.lengthCm * 100}%`,
                  }}
                  className="court-landmark-tile pointer-events-none"
                >
                  <span className="truncate max-w-full">{lm.label}</span>
                </div>
              );
            })}
            {draft.placements.map(court => {
              const state = statuses?.get(court.unitId);
              const labels = statusLabels?.get(court.unitId) ?? (state ? floorStatuses[state] : undefined);
              const selected = selectedId === court.unitId;
              const disabled = disabledIds?.has(court.unitId);
              const isInvalid = Boolean(invalidUnitIds?.has(court.unitId));
              const isMaintenance = Boolean(maintenanceIds?.has(court.unitId));
              const subtypeSpec = court.courtType ? findCourtSubtypeSpec(sportCode, court.courtType) : null;
              const showSubtypeChip = Boolean(subtypeSpec && (court.courtType || onMove));
              const dimText = `${asMetres(court.widthCm)}×${asMetres(court.lengthCm)}m`;

              return (
                <button key={court.unitId} type="button" aria-pressed={selected} disabled={disabled}
                  aria-label={labels ? `${court.label} · ${labels.label}` : court.label}
                  data-state={state}
                  data-tier={court.tier ?? undefined}
                  data-invalid={isInvalid ? 'true' : undefined}
                  data-maintenance={isMaintenance ? 'true' : undefined}
                  title={labels ? `${court.label} (${dimText}) · ${labels.label}` : `${court.label} (${dimText})${isMaintenance ? ' · Đang tạm khóa' : ''}`}
                  onClick={() => onSelect(court.unitId)}
                  onPointerDown={event => {
                    if (!onMove || event.button !== 0) return;
                    onSelect(court.unitId);
                    drag.current = { id: court.unitId, pointerId: event.pointerId, x: event.clientX, y: event.clientY, initial: court };
                    event.currentTarget.setPointerCapture(event.pointerId);
                  }}
                  onPointerMove={move}
                  onPointerUp={() => { drag.current = null; }}
                  onLostPointerCapture={() => { drag.current = null; }}
                  style={{
                    left: `${court.xCm / draft.widthCm * 100}%`, top: `${court.yCm / draft.lengthCm * 100}%`,
                    width: `${court.widthCm / draft.widthCm * 100}%`, height: `${court.lengthCm / draft.lengthCm * 100}%`,
                    rotate: court.rotationDeg ? `${court.rotationDeg}deg` : undefined,
                  }}
                  className={`court-drawing-tile absolute min-w-0 overflow-hidden
                    transition-[filter,opacity] hover:z-10 hover:brightness-115 focus-visible:z-20 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white
                    ${onMove ? 'touch-none cursor-grab active:cursor-grabbing' : 'cursor-pointer disabled:cursor-not-allowed'}
                    ${selected ? 'z-20' : ''}
                    ${dimmedIds?.has(court.unitId) && !selected ? 'opacity-35' : ''}`}>
                  <CourtMarkings
                    sportCode={sportCode}
                    courtType={court.courtType}
                    landscape={court.widthCm > court.lengthCm}
                  />
                  {unitCodes?.get(court.unitId) && (
                    <span className="court-drawing-code">
                      {unitCodes.get(court.unitId)}
                      {isMaintenance ? ' · Tạm khóa' : court.tier === 'VIP' ? ' · VIP' : ''}
                    </span>
                  )}
                  <span className="court-drawing-caption pointer-events-none">
                    <span className="court-drawing-name">{court.label}</span>
                    {labels ? (
                      <span className="court-drawing-status">{labels.short}</span>
                    ) : showSubtypeChip ? (
                      <span className="court-drawing-status">
                        {subtypeSpec?.shortTag} · {dimText}
                      </span>
                    ) : null}
                  </span>
                  {onMove && selected && <Move aria-hidden="true" className="pointer-events-none absolute right-1.5 top-1.5 hidden h-3 w-3 text-[#D5F5E6] sm:block" />}
                </button>
              );
            })}
          </div>
          {!schematic && (
            <div className="col-start-2 mt-4 flex items-center gap-2 text-[10px] font-semibold tabular-nums text-[#BCD7CB]">
              <span aria-hidden="true" className="h-1.5 shrink-0 border-x border-b border-[#CBE3D8]" style={{ width: `${scaleCm / draft.widthCm * 100}%` }} />
              <span className="shrink-0">{asMetres(scaleCm)} m</span>
              <span className="ml-auto text-right">Tổng diện tích: {asMetres(draft.widthCm)} × {asMetres(draft.lengthCm)} m</span>
            </div>
          )}
        </div>
        </div>
      </div>
    </div>
  );
}
