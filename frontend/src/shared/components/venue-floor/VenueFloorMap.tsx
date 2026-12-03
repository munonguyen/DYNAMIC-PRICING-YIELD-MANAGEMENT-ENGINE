import { useId, useRef, useState, type PointerEvent } from 'react';
import { Minus, Plus } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import i18n from '@shared/i18n';
import { courtMarkingsFor } from '@shared/components/court-floor/CourtMarkings';
import { findCourtSubtypeSpec } from '@shared/components/court-floor/sportCourtSpecs';
import type { VenueFloorCourt, VenueFloorLandmark, VenueFloorLandmarkType } from '@shared/types/marketplace';

const sportPalette = [
  { fill: '#D1E7D5', ink: '#275D45', lines: '#619476' },
  { fill: '#D4E6F2', ink: '#234B69', lines: '#6894B1' },
  { fill: '#F0DFC7', ink: '#67471F', lines: '#B08B59' },
  { fill: '#E7DDF1', ink: '#513B70', lines: '#9A82B2' },
  { fill: '#F3DEC9', ink: '#724524', lines: '#B68860' },
];
const variantPalette: Record<string, (typeof sportPalette)[number]> = {
  FOOTBALL_FUTSAL: { fill: '#EEDCC9', ink: '#724524', lines: '#A77855' },
  BASKETBALL_3X3: { fill: '#F4DFCB', ink: '#814A22', lines: '#B68257' },
};
const neutral = { fill: '#E3EAE7', ink: '#425451', lines: '#A5B4AD' };
export const landmarkStyles: Record<VenueFloorLandmarkType, { label: string; fill: string; ink: string }> = {
  ENTRANCE: { get label() { return i18n.t('sharedExtra.landmarks.ENTRANCE'); }, fill: '#D7F1E5', ink: '#226953' },
  RECEPTION: { get label() { return i18n.t('sharedExtra.landmarks.RECEPTION'); }, fill: '#F5E6C1', ink: '#805916' },
  CORRIDOR: { get label() { return i18n.t('sharedExtra.landmarks.CORRIDOR'); }, fill: '#ECF7F2', ink: '#487568' },
  OBSTACLE: { get label() { return i18n.t('sharedExtra.landmarks.OBSTACLE'); }, fill: '#F5E5DC', ink: '#9B512D' },
};

export function venueSportColor(code: string) {
  if (code === 'PICKLEBALL') return sportPalette[0];
  if (code === 'BADMINTON') return sportPalette[1];
  if (code === 'TENNIS') return sportPalette[2];
  if (code === 'FOOTBALL') return sportPalette[3];
  if (code === 'BASKETBALL') return sportPalette[4];
  const hash = [...code].reduce((value, char) => (value * 31 + char.charCodeAt(0)) >>> 0, 0);
  return code ? sportPalette[hash % sportPalette.length] : neutral;
}

export interface VenueMapStatus {
  label: string;
  color: string;
  muted?: boolean;
  disabled?: boolean;
}

interface VenueFloorMapProps {
  title: string;
  widthCm: number;
  lengthCm: number;
  courts: VenueFloorCourt[];
  landmarks: VenueFloorLandmark[];
  statuses?: ReadonlyMap<string, VenueMapStatus>;
  selectedId?: string | null;
  issues?: ReadonlyMap<string, string>;
  editable?: boolean;
  onSelect?: (id: string) => void;
  onPreview?: (id: string | null) => void;
  onMove?: (id: string, xCm: number, yCm: number) => void;
}

const zoomLevels = [1, 1.5, 2, 3];
const control = 'grid h-8 w-8 place-items-center rounded-lg text-[#225341] hover:bg-[#EAF4EF] disabled:opacity-35';

export function VenueFloorMap({
  title, widthCm, lengthCm, courts, landmarks, statuses, selectedId, issues, editable = false, onSelect, onPreview, onMove,
}: VenueFloorMapProps) {
  const { t } = useTranslation();
  const gridId = useId();
  const [zoomStep, setZoomStep] = useState(0);
  const svg = useRef<SVGSVGElement>(null);
  const drag = useRef<{ id: string; pointer: number; startX: number; startY: number; xCm: number; yCm: number } | null>(null);
  const font = Math.max(widthCm, lengthCm) / 55;
  const margin = font * 2.6;
  const grid = Math.pow(10, Math.floor(Math.log10(Math.max(widthCm, lengthCm) / 10)));
  const majorGrid = grid * 5;
  const sports = [...new Map(courts.map(({ unit }) => [unit.sportCode, unit.sportName || unit.groupName])).entries()];
  const physicalScale = Math.min(Math.floor(widthCm / 400), 5) * 100;

  function coordinates(event: PointerEvent<SVGGElement>) {
    const matrix = svg.current?.getScreenCTM();
    return matrix ? new DOMPoint(event.clientX, event.clientY).matrixTransform(matrix.inverse()) : null;
  }

  function bind(id: string, xCm: number, yCm: number, label: string, disabled = false) {
    const interactive = Boolean(onSelect) && !disabled;
    return {
      'aria-label': label,
      'aria-pressed': interactive ? id === selectedId : undefined,
      role: 'button',
      tabIndex: interactive || onPreview ? 0 : -1,
      'aria-disabled': !interactive,
      onMouseEnter: () => onPreview?.(id),
      onMouseLeave: () => onPreview?.(null),
      onFocus: () => onPreview?.(id),
      onBlur: () => onPreview?.(null),
      onClick: () => { if (interactive && !editable) onSelect?.(id); },
      onKeyDown: (event: React.KeyboardEvent<SVGGElement>) => {
        if (interactive && (event.key === 'Enter' || event.key === ' ')) {
          event.preventDefault();
          onSelect?.(id);
        }
      },
      onPointerDown: (event: PointerEvent<SVGGElement>) => {
        if (!editable || !interactive || event.button !== 0) return;
        const point = coordinates(event);
        onSelect?.(id);
        if (!point) return;
        drag.current = { id, pointer: event.pointerId, startX: point.x, startY: point.y, xCm, yCm };
        event.currentTarget.setPointerCapture(event.pointerId);
      },
      onPointerMove: (event: PointerEvent<SVGGElement>) => {
        const active = drag.current;
        if (!active || active.id !== id || active.pointer !== event.pointerId) return;
        const point = coordinates(event);
        if (!point || Math.hypot(point.x - active.startX, point.y - active.startY) < 4) return;
        const step = event.shiftKey ? 1 : 10;
        onMove?.(id,
          Math.round((active.xCm + point.x - active.startX) / step) * step,
          Math.round((active.yCm + point.y - active.startY) / step) * step);
      },
      onLostPointerCapture: () => { drag.current = null; },
      onPointerCancel: () => { drag.current = null; },
      className: interactive ? 'cursor-pointer outline-none focus-visible:brightness-90' : 'outline-none',
      style: editable ? { touchAction: 'none', cursor: 'grab' } : undefined,
    };
  }

  return (
    <figure aria-label={title} className="min-w-0 overflow-hidden rounded-2xl border border-[#D7E6DE] bg-white">
      <div className="flex items-center justify-between gap-3 border-b border-[#DFEBE5] px-3.5 py-2.5 sm:px-4">
        <figcaption className="min-w-0">
          <span className="block text-sm font-bold leading-tight text-[#173D31] sm:truncate">{title}</span>
          <span className="text-[11px] tabular-nums text-[#4D695F]">{t('sharedExtra.venueFloor.topDownDims', { w: widthCm / 100, l: lengthCm / 100 })}</span>
        </figcaption>
        <div aria-label={t('sharedExtra.venueFloor.zoomAria')} className="flex shrink-0 items-center gap-0.5 rounded-xl border border-[#DDE9E1] p-0.5">
          <button className={control} type="button" aria-label={t('sharedExtra.venueFloor.zoomOutAria')} disabled={zoomStep === 0} onClick={() => setZoomStep(step => step - 1)}><Minus size={15} /></button>
          <span className="w-9 text-center text-[11px] font-semibold tabular-nums text-[#395D4E]">{zoomLevels[zoomStep] * 100}%</span>
          <button className={control} type="button" aria-label={t('sharedExtra.venueFloor.zoomInAria')} disabled={zoomStep === zoomLevels.length - 1} onClick={() => setZoomStep(step => step + 1)}><Plus size={15} /></button>
        </div>
      </div>
      <div className="overflow-auto bg-[#F2F7F3]" style={{ maxHeight: 'min(64vh, 46rem)' }}>
        <svg ref={svg} viewBox={`${-margin} ${-margin} ${widthCm + 2 * margin} ${lengthCm + 2 * margin}`}
          className="block max-w-none select-none" style={{ width: `${zoomLevels[zoomStep] * 100}%` }}
          aria-label={t('sharedExtra.venueFloor.svgAria')}>
          <defs>
            <pattern id={`${gridId}-minor`} width={grid} height={grid} patternUnits="userSpaceOnUse">
              <path d={`M ${grid} 0 H 0 V ${grid}`} fill="none" stroke="#E4EEE7" vectorEffect="non-scaling-stroke" />
            </pattern>
            <pattern id={`${gridId}-major`} width={majorGrid} height={majorGrid} patternUnits="userSpaceOnUse">
              <path d={`M ${majorGrid} 0 H 0 V ${majorGrid}`} fill="none" stroke="#D3E3DB" vectorEffect="non-scaling-stroke" />
            </pattern>
          </defs>
          <rect width={widthCm} height={lengthCm} fill="#FAFCFA" />
          <rect width={widthCm} height={lengthCm} fill={`url(#${gridId}-minor)`} />
          <rect width={widthCm} height={lengthCm} fill={`url(#${gridId}-major)`} stroke="#97B1A4" vectorEffect="non-scaling-stroke" />
          <text x={0} y={-font * 0.65} fontSize={font * 0.88} fontWeight="600" fill="#496658">0,0</text>
          {physicalScale > 0 && (
            <g aria-hidden="true" transform={`translate(${widthCm - physicalScale} ${lengthCm + font * 1.45})`}>
              <path d={`M 0 ${-font * 0.22} V 0 H ${physicalScale} V ${-font * 0.22}`} fill="none" stroke="#3F6958" vectorEffect="non-scaling-stroke" />
              <text x={physicalScale / 2} y={-font * 0.28} textAnchor="middle" fontSize={font * 0.84} fill="#496658">{physicalScale / 100} m</text>
            </g>
          )}
          {landmarks.map(landmark => {
            const { id, type, label, xCm, yCm, widthCm: width, lengthCm: depth } = landmark;
            const style = landmarkStyles[type];
            const color = issues?.has(id) ? '#B94141' : style.ink;
            const textSize = Math.min(font * 0.85, width / Math.max(label.length * 0.58, 3), depth * 0.5);
            return (
              <g key={id} transform={`translate(${xCm} ${yCm})`} {...bind(id, xCm, yCm, label, !editable)}>
                <title>{label}</title>
                <rect width={width} height={depth} rx={Math.min(font * 0.3, width / 5, depth / 5)} fill={style.fill}
                  stroke={color} strokeWidth={id === selectedId ? 2.5 : 1} strokeDasharray={type === 'CORRIDOR' ? '5 3' : undefined} vectorEffect="non-scaling-stroke" />
                <text x={width / 2} y={depth / 2} dominantBaseline="central" textAnchor="middle" fontSize={textSize} fontWeight="700" fill={color} pointerEvents="none">{label}</text>
              </g>
            );
          })}
          {courts.map(({ placement, unit }) => {
            const { unitId, label, widthCm: width, lengthCm: depth, xCm, yCm, rotationDeg } = placement;
            const selected = selectedId === unitId;
            const status = statuses?.get(unitId);
            const model = findCourtSubtypeSpec(unit.sportCode, placement.modelCode);
            const color = status?.muted ? neutral : variantPalette[model.code] ?? venueSportColor(unit.sportCode);
            const landscape = width > depth;
            const cx = width / 2;
            const cy = depth / 2;
            const pad = Math.min(width, depth) * 0.09;
            const rotation = `rotate(${rotationDeg} ${cx} ${cy})`;
            const stroke = issues?.has(unitId) ? '#B94141' : selected ? '#185843' : color.lines;
            const shortLabel = label.length > 18 ? `${label.slice(0, 17)}…` : label;
            const hasAlias = label !== unit.unitNumber;
            const textSize = Math.min(font * 1.02, Math.min(width, depth) / Math.max(shortLabel.length * 0.63 + 1.3, 4));
            const badgeWidth = Math.min(width, depth, Math.max(textSize * 4.2, (shortLabel.length * 0.62 + 1.4) * textSize));
            const badgeHeight = textSize * 2.65;
            const subtitle = hasAlias ? `${unit.unitNumber} · ${model.shortTag}` : model.shortTag;
            const subtitleSize = Math.min(textSize * 0.71, badgeWidth / (subtitle.length * 0.67 + 2));
            const accessibleLabel = [unit.unitNumber, label, model.name, status?.label].filter(Boolean).join(' · ');
            return (
              <g key={unitId} transform={`translate(${xCm} ${yCm})`} {...bind(unitId, xCm, yCm, accessibleLabel, status?.disabled)}>
                <title>{accessibleLabel}</title>
                <g transform={rotation}>
                  <rect width={width} height={depth} rx={pad * 0.75} fill={color.fill} stroke={stroke}
                    strokeWidth={selected ? 3 : 1.3} vectorEffect="non-scaling-stroke" />
                  <rect x={pad} y={pad} width={width - 2 * pad} height={depth - 2 * pad} fill="none"
                    stroke={color.lines} opacity=".76" vectorEffect="non-scaling-stroke" />
                  <g aria-hidden="true" data-court-model={model.code}>
                    {courtMarkingsFor(unit.sportCode, model.code).map((mark, index) => {
                      const [x, y, w, h] = landscape
                        ? [mark.y, mark.x, mark.height, mark.width]
                        : [mark.x, mark.y, mark.width, mark.height];
                      const markX = pad + (width - pad * 2) * x / 100;
                      const markY = pad + (depth - pad * 2) * y / 100;
                      const markW = (width - pad * 2) * w / 100;
                      const markH = (depth - pad * 2) * h / 100;
                      const strokeProps = { stroke: color.lines, opacity: 0.83, vectorEffect: 'non-scaling-stroke' };
                      if (mark.kind === 'line' || mark.kind === 'net') {
                        return <line key={index} x1={markX} y1={markY} x2={markX + markW} y2={markY + markH}
                          strokeDasharray={mark.kind === 'net' ? '3 2' : undefined} {...strokeProps} />;
                      }
                      if (mark.kind === 'circle') {
                        return <ellipse key={index} cx={markX + markW / 2} cy={markY + markH / 2}
                          rx={markW / 2} ry={markH / 2} fill="none" {...strokeProps} />;
                      }
                      return <rect key={index} x={markX} y={markY} width={markW} height={markH}
                        fill={mark.kind === 'zone' ? color.lines : 'none'}
                        fillOpacity={mark.kind === 'zone' ? 0.18 : undefined} {...strokeProps} />;
                    })}
                  </g>
                </g>
                <g aria-hidden="true" pointerEvents="none">
                  <rect x={cx - badgeWidth / 2} y={cy - badgeHeight / 2} width={badgeWidth} height={badgeHeight}
                    rx={textSize * 0.56} fill={selected ? '#174A37' : '#FFFFFF'} opacity={selected ? 1 : 0.94} />
                  <text x={cx - (status ? textSize * 0.35 : 0)} y={cy - textSize * 0.42}
                    dominantBaseline="central" textAnchor="middle" fontSize={textSize} fontWeight="750"
                    fill={selected ? 'white' : color.ink}>{shortLabel}</text>
                  <text x={cx} y={cy + textSize * 0.63} dominantBaseline="central" textAnchor="middle"
                    fontSize={subtitleSize} fontWeight="650" fill={selected ? '#E3F3EA' : color.ink}>{subtitle}</text>
                  {status && <circle cx={cx + badgeWidth / 2 - textSize * 0.45} cy={cy - textSize * 0.42}
                    r={textSize * 0.22} fill={selected && status.color === '#29734D' ? '#B7E3C8' : status.color} />}
                </g>
              </g>
            );
          })}
        </svg>
      </div>
      {sports.length > 0 && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 border-t border-[#DFEBE5] px-3.5 py-2.5 text-[11px] font-medium text-[#395D4E]" aria-label={t('sharedExtra.venueFloor.legendAria')}>
          {sports.map(([code, name]) => (
            <span key={code} className="inline-flex items-center gap-1.5">
              <i className="h-2.5 w-2.5 rounded-sm border" style={{ background: venueSportColor(code).fill, borderColor: venueSportColor(code).lines }} />
              {name}
            </span>
          ))}
        </div>
      )}
    </figure>
  );
}
