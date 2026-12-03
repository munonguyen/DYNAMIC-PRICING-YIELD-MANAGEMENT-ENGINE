import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';
import {
  AlertTriangle,
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Ban,
  Check,
  CheckCircle2,
  Compass,
  Grid2X2,
  Layers,
  Magnet,
  MapPin,
  PauseCircle,
  Pencil,
  PencilRuler,
  PlayCircle,
  Plus,
  RotateCcw,
  RotateCw,
  Search,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { marketplaceApi } from '@shared/api/marketplaceApi';
import { InlineAlertBanner } from '@shared/components/ui/SystemToast';
import { describeSystemError } from '@shared/utils/systemMessages';
import type {
  CourtFloorDraft,
  CourtFloorPlacement,
  CourtFloorUnit,
  FloorLandmark,
  FloorLandmarkType,
  PhysicalCourtUnit,
  PublishedListing,
  VenueEnvironmentType,
  VenueModelSpec,
} from '@shared/types/marketplace';
import {
  arrangeCourts,
  asMetres,
  buildVenueArchetypeDraft,
  CourtFloorCanvas,
  courtDisplayName,
  suggestedColumns,
  VENUE_FLOOR_ARCHETYPES,
  type VenueFloorArchetype,
} from '@shared/components/court-floor/CourtFloorCanvas';
import {
  computeRecommendedPlotSize,
  COURT_TIER_OPTIONS,
  findCourtSubtypeSpec,
  getCourtSubtypesForSport,
  getLandPlotPresets,
  smartPackPlacements,
} from '@shared/components/court-floor/sportCourtSpecs';
import {
  isRotatedRectInside,
  rotatedRectRadius,
  rotatedRectsOverlap,
} from '@shared/components/venue-floor/venueGeometry';

function normalizeAngle360(deg: number): number {
  if (!Number.isFinite(deg)) return 0;
  const mod = Math.round(deg) % 360;
  return mod < 0 ? mod + 360 : mod;
}

const fieldStyle =
  'min-h-9 w-full rounded-xl border border-[#D4E2D9] bg-white px-3 text-sm font-semibold tabular-nums text-[#163D2D] transition focus:border-[#16422C] focus-visible:outline-[#398563]';
const actionStyle =
  'inline-flex min-h-9 cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-[#D4E2D9] bg-white px-3 text-xs font-semibold text-[#16422C] transition hover:border-[#A7C4B3] hover:bg-[#EDF5EF] disabled:cursor-not-allowed disabled:opacity-50';

const ENVIRONMENT_OPTIONS: { id: VenueEnvironmentType; labelKey: string }[] = [
  { id: 'INDOOR', labelKey: 'lessorExtra.courtFloor.env.indoor' },
  { id: 'COVERED_DOME', labelKey: 'lessorExtra.courtFloor.env.coveredDome' },
  { id: 'OUTDOOR', labelKey: 'lessorExtra.courtFloor.env.outdoor' },
];

const VENUE_AMENITY_KEYS = [
  'lessorExtra.courtFloor.venueAmenities.roof',
  'lessorExtra.courtFloor.venueAmenities.led',
  'lessorExtra.courtFloor.venueAmenities.locker',
  'lessorExtra.courtFloor.venueAmenities.canteen',
  'lessorExtra.courtFloor.venueAmenities.parking',
  'lessorExtra.courtFloor.venueAmenities.personalLocker',
  'lessorExtra.courtFloor.venueAmenities.spectators',
] as const;

const COURT_FEATURE_KEYS = [
  'lessorExtra.courtFloor.courtFeatures.vip',
  'lessorExtra.courtFloor.courtFeatures.covered',
  'lessorExtra.courtFloor.courtFeatures.ac',
  'lessorExtra.courtFloor.courtFeatures.compLights',
  'lessorExtra.courtFloor.courtFeatures.nearReception',
  'lessorExtra.courtFloor.courtFeatures.lowSun',
  'lessorExtra.courtFloor.courtFeatures.breeze',
  'lessorExtra.courtFloor.courtFeatures.quiet',
] as const;

const LANDMARK_PRESETS: { type: FloorLandmarkType; labelKey: string; w: number; l: number }[] = [
  { type: 'OBSTACLE', labelKey: 'lessorExtra.courtFloor.landmarks.obstacle', w: 400, l: 400 },
  { type: 'ENTRANCE', labelKey: 'lessorExtra.courtFloor.landmarks.entrance', w: 420, l: 160 },
  { type: 'RECEPTION', labelKey: 'lessorExtra.courtFloor.landmarks.reception', w: 480, l: 180 },
  { type: 'CORRIDOR', labelKey: 'lessorExtra.courtFloor.landmarks.corridor', w: 240, l: 900 },
  { type: 'CANTEEN', labelKey: 'lessorExtra.courtFloor.landmarks.canteen', w: 450, l: 240 },
  { type: 'LOCKER', labelKey: 'lessorExtra.courtFloor.landmarks.locker', w: 460, l: 240 },
  { type: 'PARKING', labelKey: 'lessorExtra.courtFloor.landmarks.parking', w: 600, l: 260 },
  { type: 'VIP_LOUNGE', labelKey: 'lessorExtra.courtFloor.landmarks.vipLounge', w: 460, l: 200 },
];

type UnitLiveStatus = 'ACTIVE' | 'MAINTENANCE';

function MeterField({
  label,
  cm,
  onChange,
  min = 0,
}: {
  label: string;
  cm: number;
  onChange: (cm: number) => void;
  min?: number;
}) {
  return (
    <label className="min-w-0 space-y-1">
      <span className="block text-[11px] font-semibold text-[#476153]">{label}</span>
      <div className="relative">
        <input
          type="number"
          min={min}
          max={500}
          step="0.1"
          inputMode="decimal"
          value={cm || min === 0 ? Math.round((cm / 100) * 100) / 100 : ''}
          onChange={(event) => onChange(Math.round(Number(event.target.value) * 100))}
          className={`${fieldStyle} pr-7`}
        />
        <span aria-hidden="true" className="pointer-events-none absolute right-2.5 top-2 text-xs text-[#537064]">
          m
        </span>
      </div>
    </label>
  );
}

function analyzeLayout(draft: CourtFloorDraft, unitCount: number, t: TFunction) {
  const invalidIds = new Set<string>();
  let blockingProblem: string | null = null;
  let obstacleWarning: string | null = null;

  if ([draft.widthCm, draft.lengthCm].some((value) => value < 100 || value > 50_000)) {
    blockingProblem = t('lessorExtra.courtFloor.analysis.plotRange');
  } else if (draft.placements.length !== unitCount) {
    blockingProblem = t('lessorExtra.courtFloor.analysis.missingPlacements', { count: unitCount });
  }

  const obstacles = (draft.landmarks ?? []).filter((lm) => lm.type === 'OBSTACLE');
  const names = new Set<string>();

  for (const [index, court] of draft.placements.entries()) {
    const label = court.label.trim();
    if (!label) {
      invalidIds.add(court.unitId);
      blockingProblem ??= t('lessorExtra.courtFloor.analysis.emptyLabel');
    } else {
      const lower = label.toLocaleLowerCase('vi');
      if (names.has(lower)) {
        invalidIds.add(court.unitId);
        blockingProblem ??= t('lessorExtra.courtFloor.analysis.duplicateLabel', { label });
      }
      names.add(lower);
    }

    if (court.widthCm < 25 || court.lengthCm < 25) {
      invalidIds.add(court.unitId);
      blockingProblem ??= t('lessorExtra.courtFloor.analysis.minCourtSize', {
        label: label || t('lessorExtra.courtFloor.analysis.defaultCourtName'),
      });
    }
    const courtRect = {
      xCm: court.xCm,
      yCm: court.yCm,
      widthCm: court.widthCm,
      lengthCm: court.lengthCm,
      rotationDeg: court.rotationDeg ?? 0,
    };
    if (!isRotatedRectInside(courtRect, draft.widthCm, draft.lengthCm)) {
      invalidIds.add(court.unitId);
      blockingProblem ??= t('lessorExtra.courtFloor.analysis.outsidePlot', {
        label: label || t('lessorExtra.courtFloor.analysis.aCourtName'),
      });
    }

    for (const other of draft.placements.slice(0, index)) {
      const otherRect = {
        xCm: other.xCm,
        yCm: other.yCm,
        widthCm: other.widthCm,
        lengthCm: other.lengthCm,
        rotationDeg: other.rotationDeg ?? 0,
      };
      if (rotatedRectsOverlap(courtRect, otherRect)) {
        invalidIds.add(court.unitId);
        invalidIds.add(other.unitId);
        blockingProblem ??= t('lessorExtra.courtFloor.analysis.overlap', { label, other: other.label });
      }
    }

    for (const obs of obstacles) {
      if (
        rotatedRectsOverlap(courtRect, {
          xCm: obs.xCm,
          yCm: obs.yCm,
          widthCm: obs.widthCm,
          lengthCm: obs.lengthCm,
          rotationDeg: 0,
        })
      ) {
        invalidIds.add(court.unitId);
        obstacleWarning ??= t('lessorExtra.courtFloor.analysis.obstacleHit', { label, obstacle: obs.label });
      }
    }
  }

  for (const lm of draft.landmarks ?? []) {
    if (!lm.label.trim()) {
      blockingProblem ??= t('lessorExtra.courtFloor.analysis.emptyLandmarkLabel');
    }
    if (
      lm.xCm < 0 ||
      lm.yCm < 0 ||
      lm.xCm + lm.widthCm > draft.widthCm ||
      lm.yCm + lm.lengthCm > draft.lengthCm
    ) {
      blockingProblem ??= t('lessorExtra.courtFloor.analysis.landmarkOutside', { label: lm.label });
    }
  }

  return { invalidIds, blockingProblem, obstacleWarning };
}

interface CourtFloorEditorProps {
  tenantId: string;
  groupId: string;
  groupName: string;
  listing?: Pick<PublishedListing, 'sportCode' | 'sportName'>;
  onClose: () => void;
  onSaved: () => void;
  onUnitsChanged?: () => void;
}

type EditorStep = 'LAND' | 'COURTS' | 'ARRANGE';
type CourtFilterMode = 'ALL' | 'ACTIVE' | 'MAINTENANCE' | 'ISSUES';

export function CourtFloorEditor({
  tenantId,
  groupId,
  groupName,
  listing,
  onClose,
  onSaved,
  onUnitsChanged,
}: CourtFloorEditorProps) {
  const { t, i18n } = useTranslation();
  const locale = i18n.resolvedLanguage?.startsWith('en') ? 'en-US' : 'vi-VN';
  const venueAmenities = useMemo(() => VENUE_AMENITY_KEYS.map((k) => t(k)), [t]);
  const courtFeatures = useMemo(() => COURT_FEATURE_KEYS.map((k) => t(k)), [t]);
  const dialog = useRef<HTMLDialogElement>(null);
  const courtEditPanelRef = useRef<HTMLDivElement>(null);

  const [units, setUnits] = useState<CourtFloorUnit[]>([]);
  const [unitStatuses, setUnitStatuses] = useState<Map<string, UnitLiveStatus>>(() => new Map());
  const [draft, setDraft] = useState<CourtFloorDraft | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [selectedLandmarkId, setSelectedLandmarkId] = useState<string | null>(null);
  const [step, setStep] = useState<EditorStep>('COURTS');
  const [columns, setColumns] = useState(1);
  const [snapGridCm, setSnapGridCm] = useState<number>(50);
  const [request, setRequest] = useState(0);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const [autoPlacedCount, setAutoPlacedCount] = useState(0);

  // Step 2: Add new physical units (single / batch + default type & tier)
  const [addPanelOpen, setAddPanelOpen] = useState(false);
  const [addUnitsCount, setAddUnitsCount] = useState<number>(1);
  const [addUnitsPrefix, setAddUnitsPrefix] = useState<string>('SAN_');
  const [addDefaultSubtype, setAddDefaultSubtype] = useState<string>('');
  const [addDefaultTier, setAddDefaultTier] = useState<string>('STANDARD');
  const [addingUnits, setAddingUnits] = useState<boolean>(false);

  // Step 2: Per-court list filter, inline code edit, pause/resume, delete/retire
  const [courtQuery, setCourtQuery] = useState('');
  const [courtFilter, setCourtFilter] = useState<CourtFilterMode>('ALL');
  const [editingCodeValue, setEditingCodeValue] = useState('');
  const [busyUnitId, setBusyUnitId] = useState<string | null>(null);
  const [deleteTargetId, setDeleteTargetId] = useState<string | null>(null);

  const sportSubtypes = useMemo(
    () => getCourtSubtypesForSport(listing?.sportCode),
    [listing?.sportCode]
  );
  const landPresets = useMemo(
    () => getLandPlotPresets(listing?.sportCode),
    [listing?.sportCode]
  );

  useEffect(() => {
    setAddDefaultSubtype(sportSubtypes[0]?.code ?? '');
  }, [sportSubtypes]);

  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => element?.close();
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    setError(null);
    setDraft(null);
    setAutoPlacedCount(0);
    setDeleteTargetId(null);

    void Promise.all([
      marketplaceApi.getCourtFloor(tenantId, groupId, controller.signal),
      marketplaceApi.getGroupUnits(groupId).catch(() => [] as PhysicalCourtUnit[]),
    ])
      .then(([{ layout, units: floorUnits }, physicalUnits]) => {
        if (controller.signal.aborted) return;

        const nextStatuses = new Map<string, UnitLiveStatus>();
        for (const u of physicalUnits) {
          if (u.status === 'MAINTENANCE' || u.status === 'ACTIVE') {
            nextStatuses.set(u.id, u.status);
          }
        }
        for (const u of floorUnits) {
          if (!nextStatuses.has(u.id)) {
            nextStatuses.set(u.id, 'ACTIVE');
          }
        }

        const activeIds = new Set(floorUnits.map((unit) => unit.id));
        const defaultSpec = findCourtSubtypeSpec(listing?.sportCode);
        setUnits(floorUnits);
        setUnitStatuses(nextStatuses);
        setSelectedId(floorUnits[0]?.id ?? null);
        setColumns(suggestedColumns(floorUnits.length));

        if (!layout) {
          const plot = computeRecommendedPlotSize(
            floorUnits.length,
            defaultSpec.widthCm,
            defaultSpec.lengthCm,
            140,
            260
          );
          const initialLandmarks: FloorLandmark[] = [
            {
              id: 'lm-entrance',
              type: 'RECEPTION',
              label: t('lessorExtra.courtFloor.defaultReceptionLabel'),
              xCm: 60,
              yCm: 20,
              widthCm: Math.min(520, plot.widthCm - 120),
              lengthCm: 140,
            },
          ];
          const seedPlacements: CourtFloorPlacement[] = floorUnits.map((u) => ({
            unitId: u.id,
            label: courtDisplayName(u.unitNumber),
            xCm: 0,
            yCm: 0,
            widthCm: defaultSpec.widthCm,
            lengthCm: defaultSpec.lengthCm,
            courtType: defaultSpec.code,
            surfaceSpec: defaultSpec.recommendedSurface,
            tier: defaultSpec.defaultTier ?? 'STANDARD',
          }));
          const packed = smartPackPlacements(
            floorUnits,
            seedPlacements,
            plot.widthCm,
            plot.lengthCm,
            initialLandmarks,
            listing?.sportCode,
            140
          );
          const minNeededW = packed.reduce((m, c) => Math.max(m, c.xCm + c.widthCm + 140), plot.widthCm);
          const minNeededL = packed.reduce((m, c) => Math.max(m, c.yCm + c.lengthCm + 140), plot.lengthCm);
          setDraft({
            widthCm: Math.min(50_000, minNeededW),
            lengthCm: Math.min(50_000, minNeededL),
            version: 0,
            placements: packed,
            archetype: 'PARALLEL_FACING',
            venueModel: {
              environmentType: 'COVERED_DOME',
              surfaceType: defaultSpec.recommendedSurface,
              lightingType: t('lessorExtra.courtFloor.defaultLightingType'),
              ceilingHeightM: '9.5',
              amenities: [
                t('lessorExtra.courtFloor.venueAmenities.roof'),
                t('lessorExtra.courtFloor.venueAmenities.led'),
              ],
              overviewNote: '',
            },
            landmarks: initialLandmarks,
          });
          setSelectedLandmarkId('lm-entrance');
          return;
        }

        const retained = layout.placements.filter((court) => activeIds.has(court.unitId));
        const placedIds = new Set(retained.map((court) => court.unitId));
        const missing = floorUnits.filter((unit) => !placedIds.has(unit.id));
        const baseModel: VenueModelSpec = layout.venueModel ?? {
          environmentType: 'COVERED_DOME',
          amenities: [],
        };
        const baseLandmarks: FloorLandmark[] = layout.landmarks ?? [];

        if (missing.length === 0) {
          setDraft({
            ...layout,
            placements: retained,
            venueModel: baseModel,
            landmarks: baseLandmarks,
          });
          setSelectedLandmarkId(baseLandmarks[0]?.id ?? null);
          return;
        }

        const packedAll = smartPackPlacements(
          floorUnits,
          retained,
          layout.widthCm,
          layout.lengthCm,
          baseLandmarks,
          listing?.sportCode,
          120,
          { preserveExisting: true }
        );
        const neededWidth = packedAll.reduce(
          (m, item) => Math.max(m, item.xCm + item.widthCm + 140),
          layout.widthCm
        );
        const neededLength = packedAll.reduce(
          (m, item) => Math.max(m, item.yCm + item.lengthCm + 140),
          layout.lengthCm
        );
        setAutoPlacedCount(missing.length);
        setSelectedId(missing[0].id);
        setDraft({
          ...layout,
          widthCm: Math.min(50_000, neededWidth),
          lengthCm: Math.min(50_000, neededLength),
          placements: packedAll,
          venueModel: baseModel,
          landmarks: baseLandmarks,
        });
        setSelectedLandmarkId(baseLandmarks[0]?.id ?? null);
      })
      .catch((cause) => {
        if (!controller.signal.aborted) {
          setError(describeSystemError(cause, t('lessorExtra.courtFloor.loadError')).message);
        }
      });
    return () => controller.abort();
  }, [tenantId, groupId, request, listing?.sportCode, t]);

  const selected = draft?.placements.find((item) => item.unitId === selectedId);
  const selectedUnit = units.find((unit) => unit.id === selectedId);
  const selectedLandmark = (draft?.landmarks ?? []).find((lm) => lm.id === selectedLandmarkId);

  useEffect(() => {
    setEditingCodeValue(selectedUnit?.unitNumber ?? '');
  }, [selectedUnit?.id, selectedUnit?.unitNumber]);

  const analysis = useMemo(
    () => (draft ? analyzeLayout(draft, units.length, t) : { invalidIds: new Set<string>(), blockingProblem: null, obstacleWarning: null }),
    [draft, units.length, t]
  );

  const maintenanceIds = useMemo(() => {
    const ids = new Set<string>();
    for (const [id, st] of unitStatuses.entries()) {
      if (st === 'MAINTENANCE') ids.add(id);
    }
    return ids;
  }, [unitStatuses]);

  const activeUnitCount = units.length - maintenanceIds.size;
  const maintenanceUnitCount = maintenanceIds.size;

  const filteredUnits = useMemo(() => {
    const q = courtQuery.trim().toLocaleLowerCase('vi');
    return units.filter((u) => {
      const status = unitStatuses.get(u.id) ?? 'ACTIVE';
      if (courtFilter === 'ACTIVE' && status !== 'ACTIVE') return false;
      if (courtFilter === 'MAINTENANCE' && status !== 'MAINTENANCE') return false;
      if (courtFilter === 'ISSUES' && !analysis.invalidIds.has(u.id)) return false;
      if (!q) return true;
      const p = draft?.placements.find((item) => item.unitId === u.id);
      return (
        u.unitNumber.toLocaleLowerCase('vi').includes(q) ||
        (p?.label ?? '').toLocaleLowerCase('vi').includes(q) ||
        (p?.zoneName ?? '').toLocaleLowerCase('vi').includes(q)
      );
    });
  }, [units, unitStatuses, courtFilter, courtQuery, analysis.invalidIds, draft?.placements]);

  const issue = analysis.blockingProblem ?? analysis.obstacleWarning;
  const validSurface = Boolean(
    draft && draft.widthCm >= 100 && draft.lengthCm >= 100 && draft.widthCm <= 50_000 && draft.lengthCm <= 50_000
  );

  const landAreaSqm = draft ? Math.round((draft.widthCm / 100) * (draft.lengthCm / 100)) : 0;
  const courtsAreaSqm = draft
    ? Math.round(draft.placements.reduce((sum, c) => sum + (c.widthCm / 100) * (c.lengthCm / 100), 0))
    : 0;
  const utilizationPct = landAreaSqm > 0 ? Math.round((courtsAreaSqm / landAreaSqm) * 100) : 0;

  const editPlacement = (id: string, change: Partial<CourtFloorPlacement>) => {
    if (saving) return;
    setDraft((current) =>
      current && {
        ...current,
        placements: current.placements.map((court) =>
          court.unitId === id ? { ...court, ...change } : court
        ),
      }
    );
  };

  const applySubtypeToCourt = (unitId: string, subtypeCode: string) => {
    const spec = findCourtSubtypeSpec(listing?.sportCode, subtypeCode);
    editPlacement(unitId, {
      courtType: spec.code,
      widthCm: spec.widthCm,
      lengthCm: spec.lengthCm,
      surfaceSpec: spec.recommendedSurface,
      ...(spec.defaultTier ? { tier: spec.defaultTier } : {}),
    });
  };

  const applySubtypeToAllCourts = (subtypeCode: string) => {
    if (!draft) return;
    const spec = findCourtSubtypeSpec(listing?.sportCode, subtypeCode);
    const updated = draft.placements.map((court) => ({
      ...court,
      courtType: spec.code,
      widthCm: spec.widthCm,
      lengthCm: spec.lengthCm,
      surfaceSpec: court.surfaceSpec || spec.recommendedSurface,
    }));
    const recPlot = computeRecommendedPlotSize(units.length, spec.widthCm, spec.lengthCm, 130, 220);
    const packed = smartPackPlacements(
      units,
      updated,
      Math.max(draft.widthCm, recPlot.widthCm),
      Math.max(draft.lengthCm, recPlot.lengthCm),
      draft.landmarks ?? [],
      listing?.sportCode,
      130
    );
    setDraft({
      ...draft,
      placements: packed,
      widthCm: Math.min(50_000, packed.reduce((m, c) => Math.max(m, c.xCm + c.widthCm + 140), Math.max(draft.widthCm, recPlot.widthCm))),
      lengthCm: Math.min(50_000, packed.reduce((m, c) => Math.max(m, c.yCm + c.lengthCm + 140), draft.lengthCm)),
    });
    setStatusNotice(t('lessorExtra.courtFloor.appliedSubtypeAllNotice', { name: spec.name, count: units.length }));
  };

  const fitPlotToCourts = () => {
    if (!draft) return;
    const defaultSpec = findCourtSubtypeSpec(listing?.sportCode);
    const firstP = draft.placements[0];
    const recPlot = computeRecommendedPlotSize(
      units.length,
      firstP?.widthCm ?? defaultSpec.widthCm,
      firstP?.lengthCm ?? defaultSpec.lengthCm,
      140,
      260
    );
    const packed = smartPackPlacements(
      units,
      draft.placements,
      recPlot.widthCm,
      recPlot.lengthCm,
      draft.landmarks ?? [],
      listing?.sportCode,
      140
    );
    const neededW = packed.reduce((m, c) => Math.max(m, c.xCm + c.widthCm + 140), recPlot.widthCm);
    const neededL = packed.reduce((m, c) => Math.max(m, c.yCm + c.lengthCm + 140), recPlot.lengthCm);
    setDraft({
      ...draft,
      widthCm: Math.min(50_000, neededW),
      lengthCm: Math.min(50_000, neededL),
      placements: packed,
    });
    setStatusNotice(t('lessorExtra.courtFloor.fitPlotNotice', { width: asMetres(neededW), length: asMetres(neededL), count: units.length }));
  };

  const setCourtRotation = (unitId: string, nextDeg: number) => {
    editPlacement(unitId, { rotationDeg: normalizeAngle360(nextDeg) });
  };

  const rotateSelectedCourt = (unitId: string, deltaDeg = 90) => {
    const target = draft?.placements.find((p) => p.unitId === unitId);
    if (!target || !draft) return;
    setCourtRotation(unitId, (target.rotationDeg ?? 0) + deltaDeg);
  };

  const nudgeSelectedCourt = (dxCm: number, dyCm: number) => {
    if (!selected || !draft) return;
    const [rx, ry] = rotatedRectRadius({
      xCm: 0,
      yCm: 0,
      widthCm: selected.widthCm,
      lengthCm: selected.lengthCm,
      rotationDeg: selected.rotationDeg ?? 0,
    });
    const minX = Math.round(rx - selected.widthCm / 2);
    const maxX = Math.round(draft.widthCm - rx - selected.widthCm / 2);
    const minY = Math.round(ry - selected.lengthCm / 2);
    const maxY = Math.round(draft.lengthCm - ry - selected.lengthCm / 2);
    editPlacement(selected.unitId, {
      xCm: Math.max(minX, Math.min(maxX, selected.xCm + dxCm)),
      yCm: Math.max(minY, Math.min(maxY, selected.yCm + dyCm)),
    });
  };

  const toggleCourtFeature = (unitId: string, feature: string) => {
    const target = draft?.placements.find((p) => p.unitId === unitId);
    if (!target) return;
    const existing = target.features ?? [];
    const next = existing.includes(feature)
      ? existing.filter((f) => f !== feature)
      : [...existing, feature];
    editPlacement(unitId, { features: next });
  };

  const updateVenueModel = (patch: Partial<VenueModelSpec>) => {
    if (saving) return;
    setDraft((current) =>
      current && {
        ...current,
        venueModel: { ...(current.venueModel ?? {}), ...patch },
      }
    );
  };

  const toggleVenueAmenity = (amenity: string) => {
    const existing = draft?.venueModel?.amenities ?? [];
    const next = existing.includes(amenity)
      ? existing.filter((a) => a !== amenity)
      : [...existing, amenity];
    updateVenueModel({ amenities: next });
  };

  const editLandmark = (id: string, patch: Partial<FloorLandmark>) => {
    if (saving) return;
    setDraft((current) =>
      current && {
        ...current,
        landmarks: (current.landmarks ?? []).map((lm) =>
          lm.id === id ? { ...lm, ...patch } : lm
        ),
      }
    );
  };

  const addLandmark = (preset: { type: FloorLandmarkType; labelKey: string; w: number; l: number }) => {
    if (!draft || saving) return;
    const widthCm = Math.min(preset.w, draft.widthCm);
    const lengthCm = Math.min(preset.l, draft.lengthCm);
    const created: FloorLandmark = {
      id: `lm-${Date.now().toString(36)}`,
      type: preset.type,
      label: t(preset.labelKey),
      xCm: 40,
      yCm: Math.min(Math.max(0, draft.lengthCm - lengthCm), preset.type === 'OBSTACLE' ? 220 : 20),
      widthCm,
      lengthCm,
    };
    setDraft({ ...draft, landmarks: [...(draft.landmarks ?? []), created] });
    setSelectedLandmarkId(created.id);
  };

  const removeLandmark = (id: string) => {
    if (!draft || saving) return;
    const remaining = (draft.landmarks ?? []).filter((lm) => lm.id !== id);
    setDraft({ ...draft, landmarks: remaining });
    setSelectedLandmarkId(remaining[0]?.id ?? null);
  };

  const handleAddUnits = async (quickOne = false) => {
    if (!draft || addingUnits) return;
    const count = quickOne ? 1 : Math.max(1, Math.min(20, Math.floor(addUnitsCount)));
    setAddingUnits(true);
    setError(null);
    setStatusNotice(null);
    try {
      const created = await marketplaceApi.addGroupUnits(
        groupId,
        {
          count,
          prefix: addUnitsPrefix.trim() || 'SAN',
        },
        true
      );
      const existingIds = new Set(units.map((u) => u.id));
      const newFloorUnits: CourtFloorUnit[] = created
        .filter((u) => !existingIds.has(u.id))
        .map((u) => ({ id: u.id, unitNumber: u.unitNumber }));

      if (newFloorUnits.length > 0) {
        const spec = findCourtSubtypeSpec(listing?.sportCode, addDefaultSubtype || undefined);
        const usedLabels = new Set(draft.placements.map((p) => p.label.trim().toLocaleLowerCase('vi')));
        const seedNewPlacements: CourtFloorPlacement[] = newFloorUnits.map((u) => {
          const candidate = courtDisplayName(u.unitNumber);
          const uniqueLabel = usedLabels.has(candidate.trim().toLocaleLowerCase('vi'))
            ? u.unitNumber
            : candidate;
          usedLabels.add(uniqueLabel.trim().toLocaleLowerCase('vi'));
          return {
            unitId: u.id,
            label: uniqueLabel,
            xCm: 0,
            yCm: 0,
            widthCm: spec.widthCm,
            lengthCm: spec.lengthCm,
            courtType: spec.code,
            surfaceSpec: spec.recommendedSurface,
            tier: addDefaultTier,
          };
        });

        const nextUnits = [...units, ...newFloorUnits];
        const nextStatuses = new Map(unitStatuses);
        for (const u of newFloorUnits) nextStatuses.set(u.id, 'ACTIVE');

        const packed = smartPackPlacements(
          nextUnits,
          [...draft.placements, ...seedNewPlacements],
          draft.widthCm,
          draft.lengthCm,
          draft.landmarks ?? [],
          listing?.sportCode,
          120,
          { preserveExisting: true }
        );
        const neededW = packed.reduce((m, c) => Math.max(m, c.xCm + c.widthCm + 140), draft.widthCm);
        const neededL = packed.reduce((m, c) => Math.max(m, c.yCm + c.lengthCm + 140), draft.lengthCm);

        setUnits(nextUnits);
        setUnitStatuses(nextStatuses);
        setSelectedId(newFloorUnits[0].id);
        setAddPanelOpen(false);
        setDraft({
          ...draft,
          widthCm: Math.min(50_000, neededW),
          lengthCm: Math.min(50_000, neededL),
          placements: packed,
        });
        onUnitsChanged?.();
        setStatusNotice(
          t('lessorExtra.courtFloor.addedUnitsNotice', {
            count: newFloorUnits.length,
            codes: newFloorUnits.map((u) => u.unitNumber).join(', '),
          })
        );
      }
    } catch (cause) {
      setError(describeSystemError(cause, t('lessorExtra.courtFloor.addUnitsError')).message);
    } finally {
      setAddingUnits(false);
    }
  };

  const handleRenameUnitCode = async (unitId: string) => {
    if (busyUnitId || saving) return;
    const raw = editingCodeValue.trim();
    const targetUnit = units.find((u) => u.id === unitId);
    if (!targetUnit || !raw) return;
    const normalizedPreview = raw.toUpperCase().replace(/\s+/g, '_');
    if (normalizedPreview === targetUnit.unitNumber) return;

    setBusyUnitId(unitId);
    setError(null);
    setStatusNotice(null);
    try {
      const updated = await marketplaceApi.updateGroupUnit(unitId, { unitNumber: raw });
      const prevDefaultLabel = courtDisplayName(targetUnit.unitNumber);
      setUnits((cur) => cur.map((u) => (u.id === unitId ? { ...u, unitNumber: updated.unitNumber } : u)));
      setDraft((cur) =>
        cur && {
          ...cur,
          placements: cur.placements.map((p) =>
            p.unitId === unitId && p.label === prevDefaultLabel
              ? { ...p, label: courtDisplayName(updated.unitNumber) }
              : p
          ),
        }
      );
      setEditingCodeValue(updated.unitNumber);
      onUnitsChanged?.();
      setStatusNotice(t('lessorExtra.courtFloor.renamedUnitNotice', { from: targetUnit.unitNumber, to: updated.unitNumber }));
    } catch (cause) {
      setError(describeSystemError(cause, t('lessorExtra.courtFloor.renameUnitError')).message);
    } finally {
      setBusyUnitId(null);
    }
  };

  const handleToggleUnitStatus = async (unitId: string) => {
    if (busyUnitId || saving) return;
    const targetUnit = units.find((u) => u.id === unitId);
    if (!targetUnit) return;
    const currentStatus = unitStatuses.get(unitId) ?? 'ACTIVE';
    const nextStatus: UnitLiveStatus = currentStatus === 'ACTIVE' ? 'MAINTENANCE' : 'ACTIVE';

    setBusyUnitId(unitId);
    setError(null);
    setStatusNotice(null);
    try {
      const updated = await marketplaceApi.updateGroupUnit(unitId, {
        status: nextStatus,
        reassignActiveOrders: nextStatus === 'MAINTENANCE',
      });
      const resolvedStatus: UnitLiveStatus = updated.status === 'MAINTENANCE' ? 'MAINTENANCE' : 'ACTIVE';
      setUnitStatuses((prev) => {
        const next = new Map(prev);
        next.set(unitId, resolvedStatus);
        return next;
      });
      onUnitsChanged?.();
      setStatusNotice(
        resolvedStatus === 'MAINTENANCE'
          ? t('lessorExtra.courtFloor.maintenanceOnNotice', { unitNumber: updated.unitNumber })
          : t('lessorExtra.courtFloor.maintenanceOffNotice', { unitNumber: updated.unitNumber })
      );
    } catch (cause) {
      setError(describeSystemError(cause, t('lessorExtra.courtFloor.toggleStatusError')).message);
    } finally {
      setBusyUnitId(null);
    }
  };

  const handleRetireUnit = async (unitId: string) => {
    if (!draft || busyUnitId || saving) return;
    const targetUnit = units.find((u) => u.id === unitId);
    if (!targetUnit) return;

    setBusyUnitId(unitId);
    setError(null);
    setStatusNotice(null);
    try {
      const result =
        typeof marketplaceApi.deleteGroupUnit === 'function'
          ? await marketplaceApi.deleteGroupUnit(unitId, true)
          : await (async () => {
              const patched = await marketplaceApi.updateGroupUnit(unitId, {
                status: 'RETIRED',
                reassignActiveOrders: true,
              });
              return {
                id: patched.id,
                groupId: patched.groupId,
                unitNumber: patched.unitNumber,
                status: patched.status,
                reassignedOrderCount: 0,
                reassignedToUnits: [] as string[],
                hardDeleted: false,
                floorPlanVersion: draft.version + 1,
              };
            })();
      const remainingUnits = units.filter((u) => u.id !== unitId);
      const remainingPlacements = draft.placements.filter((p) => p.unitId !== unitId);
      setUnits(remainingUnits);
      setUnitStatuses((prev) => {
        const next = new Map(prev);
        next.delete(unitId);
        return next;
      });
      setDraft({
        ...draft,
        version: result.floorPlanVersion ?? draft.version,
        placements: remainingPlacements,
      });
      if (selectedId === unitId) {
        setSelectedId(remainingUnits[0]?.id ?? null);
      }
      setDeleteTargetId(null);
      onUnitsChanged?.();
      setStatusNotice(
        result.reassignedOrderCount > 0
          ? t('lessorExtra.courtFloor.retiredReassignedNotice', {
              unitNumber: targetUnit.unitNumber,
              count: result.reassignedOrderCount,
              targets: result.reassignedToUnits.join(', '),
            })
          : result.hardDeleted
            ? t('lessorExtra.courtFloor.hardDeletedNotice', { unitNumber: targetUnit.unitNumber })
            : t('lessorExtra.courtFloor.retiredNotice', { unitNumber: targetUnit.unitNumber })
      );
    } catch (cause) {
      setError(describeSystemError(cause, t('lessorExtra.courtFloor.retireError')).message);
    } finally {
      setBusyUnitId(null);
    }
  };

  const arrangeGrid = () => {
    if (!draft || !validSurface) return;
    const existingByUnit = new Map(draft.placements.map((court) => [court.unitId, court]));
    const placements = arrangeCourts(units, draft.widthCm, draft.lengthCm, columns).map((court) => {
      const prev = existingByUnit.get(court.unitId);
      return {
        ...court,
        label: prev?.label ?? court.label,
        zoneName: prev?.zoneName,
        surfaceSpec: prev?.surfaceSpec,
        features: prev?.features,
        positionNote: prev?.positionNote,
        courtType: prev?.courtType,
        tier: prev?.tier,
      };
    });
    setDraft({ ...draft, placements });
  };

  const smartArrangeAvoidingObstacles = () => {
    if (!draft || !validSurface) return;
    const packed = smartPackPlacements(
      units,
      draft.placements,
      draft.widthCm,
      draft.lengthCm,
      draft.landmarks ?? [],
      listing?.sportCode,
      120
    );
    const neededW = packed.reduce((m, c) => Math.max(m, c.xCm + c.widthCm + 140), draft.widthCm);
    const neededL = packed.reduce((m, c) => Math.max(m, c.yCm + c.lengthCm + 140), draft.lengthCm);
    setDraft({
      ...draft,
      widthCm: Math.min(50_000, neededW),
      lengthCm: Math.min(50_000, neededL),
      placements: packed,
    });
    setStatusNotice(t('lessorExtra.courtFloor.smartArrangeNotice'));
  };

  const addMissingPlacement = () => {
    if (!draft || !selectedUnit || selected) return;
    const defaultSpec = findCourtSubtypeSpec(listing?.sportCode);
    const packed = smartPackPlacements(
      [selectedUnit],
      draft.placements,
      draft.widthCm,
      draft.lengthCm,
      draft.landmarks ?? [],
      listing?.sportCode,
      120,
      { preserveExisting: true }
    );
    const newItem = packed.find((p) => p.unitId === selectedUnit.id) ?? {
      unitId: selectedUnit.id,
      label: courtDisplayName(selectedUnit.unitNumber),
      xCm: 0,
      yCm: 0,
      widthCm: Math.min(defaultSpec.widthCm, draft.widthCm),
      lengthCm: Math.min(defaultSpec.lengthCm, draft.lengthCm),
      courtType: defaultSpec.code,
      surfaceSpec: defaultSpec.recommendedSurface,
      tier: defaultSpec.defaultTier ?? 'STANDARD',
    };
    setDraft({
      ...draft,
      widthCm: Math.min(50_000, Math.max(draft.widthCm, newItem.xCm + newItem.widthCm + 140)),
      lengthCm: Math.min(50_000, Math.max(draft.lengthCm, newItem.yCm + newItem.lengthCm + 140)),
      placements: [...draft.placements, newItem],
    });
  };

  const save = async () => {
    if (!draft || saving || units.length === 0) return;
    if (analysis.blockingProblem) {
      setError(analysis.blockingProblem);
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await marketplaceApi.saveCourtFloor(tenantId, groupId, {
        widthCm: draft.widthCm,
        lengthCm: draft.lengthCm,
        version: draft.version,
        placements: draft.placements,
        archetype: draft.archetype ?? 'PARALLEL_FACING',
        venueModel: draft.venueModel ?? {},
        landmarks: draft.landmarks ?? [],
      });
      onSaved();
    } catch (cause) {
      setError(describeSystemError(cause, t('lessorExtra.courtFloor.saveError')).message);
      setSaving(false);
    }
  };

  const focusCourtEditor = (unitId: string) => {
    setSelectedId(unitId);
    setStep('COURTS');
    requestAnimationFrame(() => {
      courtEditPanelRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    });
  };

  return (
    <dialog
      ref={dialog}
      aria-labelledby="court-floor-editor-title"
      onCancel={(event) => {
        event.preventDefault();
        if (!saving) onClose();
      }}
      className="fixed inset-0 m-auto max-h-[calc(100dvh-1.5rem)] w-[min(96vw,1360px)] max-w-none overflow-hidden rounded-[24px] border border-[#D4E2D9] bg-[#F7FAF8] text-[#163D2D] shadow-2xl backdrop:bg-[#091F19]/70"
    >
      <div className="flex h-[min(calc(100dvh-1.5rem),920px)] flex-col">
        {/* TOP STUDIO HEADER */}
        <header className="z-30 flex flex-wrap items-center justify-between gap-3 border-b border-[#DCE8E0] bg-white px-4 py-3.5 sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-[#16422C] text-[#E7F7D4] shadow-xs">
              <PencilRuler aria-hidden="true" size={19} />
            </span>
            <div className="min-w-0">
              <h2 id="court-floor-editor-title" className="truncate text-base font-bold tracking-tight sm:text-lg">
                {t('lessorExtra.courtFloor.title')}
              </h2>
              <p className="truncate text-xs font-medium text-[#537064]">
                {groupName}
                {listing?.sportName ? ` · ${listing.sportName}` : ''}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {draft && (
              <div className="hidden items-center gap-1.5 md:flex">
                <span className="rounded-full bg-[#EEF7F0] px-2.5 py-1 text-[11px] font-bold text-[#16422C] tabular-nums">
                  {t('lessorExtra.courtFloor.headerActiveCount', { count: activeUnitCount })}
                </span>
                {maintenanceUnitCount > 0 && (
                  <span className="rounded-full bg-amber-100 px-2.5 py-1 text-[11px] font-bold text-amber-900 tabular-nums">
                    {t('lessorExtra.courtFloor.headerMaintenanceCount', { count: maintenanceUnitCount })}
                  </span>
                )}
                <span className="rounded-full border border-[#DCE8E0] bg-[#FAFDFB] px-2.5 py-1 text-[11px] font-semibold text-[#476153] tabular-nums">
                  {landAreaSqm.toLocaleString(locale)} m²
                </span>
                {analysis.invalidIds.size > 0 ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-rose-100 px-2.5 py-1 text-[11px] font-bold text-rose-800">
                    <AlertTriangle size={12} /> {t('lessorExtra.courtFloor.headerInvalidCount', { count: analysis.invalidIds.size })}
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 rounded-full bg-[#E7F7D4] px-2.5 py-1 text-[11px] font-bold text-[#163D2D]">
                    <CheckCircle2 size={12} /> {t('lessorExtra.courtFloor.headerValidBadge')}
                  </span>
                )}
              </div>
            )}

            <button
              type="button"
              aria-label={t('lessorExtra.courtFloor.closeAria')}
              onClick={onClose}
              disabled={saving}
              className={`${actionStyle} px-2.5`}
            >
              <X size={18} aria-hidden="true" />
            </button>
          </div>
        </header>

        {/* HORIZONTAL SPLIT STUDIO WORKSPACE */}
        <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-4 sm:p-5 lg:overflow-hidden">
          {error && <div className="shrink-0"><InlineAlertBanner kind="error" message={error} onDismiss={() => setError(null)} /></div>}
          {statusNotice && !error && (
            <div className="shrink-0"><InlineAlertBanner kind="success" message={statusNotice} onDismiss={() => setStatusNotice(null)} /></div>
          )}
          {autoPlacedCount > 0 && !error && (
            <div className="shrink-0">
              <InlineAlertBanner
                kind="info"
                message={t('lessorExtra.courtFloor.autoPlacedInfo', { count: autoPlacedCount })}
              />
            </div>
          )}
          {!draft && !error && (
            <p role="status" className="rounded-2xl border border-[#DCE8E0] bg-white px-5 py-6 text-sm font-medium text-[#537064]">
              {t('lessorExtra.courtFloor.loading')}
            </p>
          )}

          {draft && (
            <div className="grid min-h-0 min-w-0 flex-1 items-start gap-4 lg:grid-cols-[minmax(0,1fr)_520px]">
              {/* LEFT: INTERACTIVE 2D LAND & COURT MODEL (PINNED) */}
              <div className="min-w-0 space-y-2.5 lg:flex lg:max-h-full lg:flex-col">
                {validSurface ? (
                  <CourtFloorCanvas
                    draft={draft}
                    selectedId={selectedId}
                    onSelect={(id) => {
                      setSelectedId(id);
                      if (step === 'LAND') setStep('COURTS');
                    }}
                    selectedLandmarkId={selectedLandmarkId}
                    onSelectLandmark={(id) => {
                      setSelectedLandmarkId(id);
                      setStep('LAND');
                    }}
                    unitCodes={new Map(units.map((u) => [u.id, u.unitNumber]))}
                    sportCode={listing?.sportCode}
                    sportName={listing?.sportName}
                    archetype={draft.archetype as VenueFloorArchetype | undefined}
                    snapGridCm={snapGridCm}
                    invalidUnitIds={analysis.invalidIds}
                    maintenanceIds={maintenanceIds}
                    onMove={(id, xCm, yCm) => editPlacement(id, { xCm, yCm })}
                    onMoveLandmark={(id, xCm, yCm) => editLandmark(id, { xCm, yCm })}
                  />
                ) : (
                  <p className="rounded-2xl border border-[#DCE8E0] bg-white p-5 text-sm">
                    {t('lessorExtra.courtFloor.invalidPlotPrompt')}
                  </p>
                )}

                {/* Quick Interactive Canvas Bar */}
                <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 rounded-2xl border border-[#DCE8E0] bg-white px-4 py-2.5 text-xs text-[#476153] shadow-2xs">
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 tabular-nums">
                    <span>
                      {t('lessorExtra.courtFloor.landMetricPrefix')}{' '}
                      <strong className="text-[#163D2D]">{asMetres(draft.widthCm)}×{asMetres(draft.lengthCm)}m</strong> ({landAreaSqm.toLocaleString(locale)} m²)
                    </span>
                    <span className="text-[#B6C8BD]">•</span>
                    <span>
                      {t('lessorExtra.courtFloor.courtsMetricPrefix')}{' '}
                      <strong className="text-[#163D2D]">{courtsAreaSqm.toLocaleString(locale)} m²</strong> ({utilizationPct}%)
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {analysis.invalidIds.size > 0 && (
                      <button
                        type="button"
                        onClick={smartArrangeAvoidingObstacles}
                        style={{ backgroundColor: '#be123c', color: '#ffffff' }}
                        className="inline-flex cursor-pointer items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-bold shadow-xs transition hover:opacity-90"
                      >
                        <Sparkles size={12} /> {t('lessorExtra.courtFloor.autoResolveOverlapBtn')}
                      </button>
                    )}
                    <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-[#F4F8F5] px-2.5 py-1 text-[11px] font-semibold text-[#16422C]">
                      <Magnet size={13} />
                      <input
                        type="checkbox"
                        checked={snapGridCm === 50}
                        onChange={(e) => setSnapGridCm(e.target.checked ? 50 : 10)}
                        className="accent-[#16422C]"
                      />
                      {t('lessorExtra.courtFloor.snapGridLabel')}
                    </label>
                  </div>
                </div>
              </div>

              {/* RIGHT: INDEPENDENTLY SCROLLABLE SETTINGS PANEL */}
              <div className="min-h-0 min-w-0 space-y-3 lg:h-full lg:overflow-y-auto lg:pr-1">
                {/* Crisp Segmented Tabs */}
                <nav
                  aria-label={t('lessorExtra.courtFloor.stepsNavAria')}
                  className="sticky top-0 z-10 grid grid-cols-3 gap-1.5 rounded-2xl border border-[#D4E2D9] bg-white p-1.5 text-xs font-bold shadow-2xs"
                >
                  {([
                    { id: 'LAND', num: '1', label: t('lessorExtra.courtFloor.stepLandTab'), Icon: Layers },
                    { id: 'COURTS', num: '2', label: t('lessorExtra.courtFloor.stepCourtsTab', { count: units.length }), Icon: Grid2X2 },
                    { id: 'ARRANGE', num: '3', label: t('lessorExtra.courtFloor.stepArrangeTab'), Icon: Compass },
                  ] as const).map(({ id, num, label, Icon }) => {
                    const active = step === id;
                    return (
                      <button
                        key={id}
                        type="button"
                        onClick={() => setStep(id)}
                        className={`inline-flex cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap rounded-xl px-2.5 py-2.5 transition ${
                          active
                            ? 'bg-[#16422C] text-white shadow-xs'
                            : 'text-[#476153] hover:bg-[#F3F8F5]'
                        }`}
                      >
                        <span
                          className={`grid h-5 w-5 shrink-0 place-items-center rounded-full text-[10.5px] font-extrabold ${
                            active ? 'bg-[#E7F7D4] text-[#0F172A]' : 'bg-[#E4EFE8] text-[#16422C]'
                          }`}
                        >
                          {num}
                        </span>
                        <Icon size={13} className="hidden shrink-0 sm:inline" />
                        <span>{label}</span>
                      </button>
                    );
                  })}
                </nav>

                {/* ================= STEP 1: LAND & TOTAL INFRASTRUCTURE ================= */}
                {step === 'LAND' && (
                  <div className="space-y-3">
                    <section aria-label={t('lessorExtra.courtFloor.landSizeSectionAria')} className="space-y-3 rounded-2xl border border-[#D4E2D9] bg-white p-4 shadow-2xs">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <h3 className="text-sm font-bold">{t('lessorExtra.courtFloor.step1Heading')}</h3>
                        <button
                          type="button"
                          onClick={fitPlotToCourts}
                          className="inline-flex cursor-pointer items-center gap-1 rounded-full bg-[#EEF7F0] px-2.5 py-1 text-[11px] font-bold text-[#16422C] transition hover:bg-[#DFEFE4]"
                        >
                          <Sparkles size={12} /> {t('lessorExtra.courtFloor.fitPlotBtn', { count: units.length })}
                        </button>
                      </div>

                      <div className="grid grid-cols-2 gap-2.5">
                        <MeterField
                          label={t('lessorExtra.courtFloor.landWidthLabel')}
                          cm={draft.widthCm}
                          min={1}
                          onChange={(widthCm) => setDraft({ ...draft, widthCm })}
                        />
                        <MeterField
                          label={t('lessorExtra.courtFloor.landLengthLabel')}
                          cm={draft.lengthCm}
                          min={1}
                          onChange={(lengthCm) => setDraft({ ...draft, lengthCm })}
                        />
                      </div>

                      <div className="space-y-1.5">
                        <span className="block text-[11px] font-semibold text-[#537064]">{t('lessorExtra.courtFloor.landPresetsLabel')}</span>
                        <div className="flex flex-wrap gap-1.5">
                          {landPresets.map((preset) => (
                            <button
                              key={preset.id}
                              type="button"
                              onClick={() =>
                                setDraft({ ...draft, widthCm: preset.widthCm, lengthCm: preset.lengthCm })
                              }
                              className="cursor-pointer rounded-full border border-[#D4E4DA] bg-[#F6FAF7] px-2.5 py-1 text-[11px] font-semibold text-[#16422C] transition hover:bg-[#E7F3EC]"
                            >
                              {preset.label}
                            </button>
                          ))}
                        </div>
                      </div>

                      {utilizationPct > 92 && (
                        <p className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] font-medium text-amber-950">
                          {t('lessorExtra.courtFloor.highUtilizationWarn', { pct: utilizationPct })}
                        </p>
                      )}

                      <div className="space-y-2.5 border-t border-[#E6EEE8] pt-3">
                        <span className="block text-xs font-semibold text-[#476153]">{t('lessorExtra.courtFloor.envLabel')}</span>
                        <div className="flex flex-wrap gap-1.5">
                          {ENVIRONMENT_OPTIONS.map((opt) => {
                            const active = (draft.venueModel?.environmentType ?? 'COVERED_DOME') === opt.id;
                            return (
                              <button
                                key={opt.id}
                                type="button"
                                onClick={() => updateVenueModel({ environmentType: opt.id })}
                                className={`cursor-pointer rounded-full border px-3 py-1 text-[11px] font-semibold transition ${
                                  active
                                    ? 'border-[#16422C] bg-[#16422C] text-white'
                                    : 'border-[#D4E4DA] bg-[#F6FAF7] text-[#476153] hover:bg-[#EDF5EF]'
                                }`}
                              >
                                {t(opt.labelKey)}
                              </button>
                            );
                          })}
                        </div>
                        <div className="grid grid-cols-2 gap-2.5">
                          <label className="block space-y-1">
                            <span className="block text-[11px] font-semibold text-[#476153]">{t('lessorExtra.courtFloor.lightingLabel')}</span>
                            <input
                              value={draft.venueModel?.lightingType ?? ''}
                              maxLength={120}
                              placeholder={t('lessorExtra.courtFloor.lightingPlaceholder')}
                              className={fieldStyle}
                              onChange={(e) => updateVenueModel({ lightingType: e.target.value })}
                            />
                          </label>
                          <label className="block space-y-1">
                            <span className="block text-[11px] font-semibold text-[#476153]">{t('lessorExtra.courtFloor.ceilingHeightLabel')}</span>
                            <input
                              value={draft.venueModel?.ceilingHeightM ?? ''}
                              maxLength={32}
                              placeholder="10.5"
                              className={fieldStyle}
                              onChange={(e) => updateVenueModel({ ceilingHeightM: e.target.value })}
                            />
                          </label>
                        </div>
                        <div className="space-y-1.5">
                          <span className="block text-[11px] font-semibold text-[#476153]">{t('lessorExtra.courtFloor.amenitiesLabel')}</span>
                          <div className="flex flex-wrap gap-1">
                            {venueAmenities.map((am) => {
                              const active = (draft.venueModel?.amenities ?? []).includes(am);
                              return (
                                <button
                                  key={am}
                                  type="button"
                                  onClick={() => toggleVenueAmenity(am)}
                                  className={`cursor-pointer rounded-full border px-2.5 py-0.5 text-[10.5px] font-semibold transition ${
                                    active
                                      ? 'border-[#16422C] bg-[#16422C] text-white'
                                      : 'border-[#D4E4DA] bg-[#F6FAF7] text-[#476153] hover:bg-[#EDF5EF]'
                                  }`}
                                >
                                  {am}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      </div>
                    </section>

                    <section aria-label={t('lessorExtra.courtFloor.landmarksSectionAria')} className="space-y-2.5 rounded-2xl border border-[#D4E2D9] bg-white p-4 shadow-2xs">
                      <h3 className="flex items-center gap-1.5 text-sm font-bold">
                        <MapPin size={14} className="text-[#16422C]" />
                        {t('lessorExtra.courtFloor.landmarksHeading', { count: draft.landmarks?.length ?? 0 })}
                      </h3>
                      <p className="text-[11px] text-[#537064]">
                        {t('lessorExtra.courtFloor.landmarksHint')}
                      </p>
                      <div className="flex flex-wrap gap-1.5">
                        {LANDMARK_PRESETS.map((preset) => (
                          <button
                            key={preset.type}
                            type="button"
                            onClick={() => addLandmark(preset)}
                            className={`inline-flex cursor-pointer items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-semibold transition ${
                              preset.type === 'OBSTACLE'
                                ? 'border-rose-200 bg-rose-50 text-rose-800 hover:bg-rose-100'
                                : 'border-[#D4E4DA] bg-[#F6FAF7] text-[#16422C] hover:bg-[#E7F3EC]'
                            }`}
                          >
                            {preset.type === 'OBSTACLE' ? <Ban size={11} /> : <Plus size={11} />}
                            {t(preset.labelKey)}
                          </button>
                        ))}
                      </div>

                      {(draft.landmarks ?? []).length > 0 && (
                        <div className="space-y-2 border-t border-[#E6EEE8] pt-2.5">
                          <select
                            value={selectedLandmarkId ?? ''}
                            onChange={(e) => setSelectedLandmarkId(e.target.value)}
                            className={fieldStyle}
                          >
                            {(draft.landmarks ?? []).map((lm) => (
                              <option key={lm.id} value={lm.id}>
                                {lm.label} ({lm.type === 'OBSTACLE' ? t('lessorExtra.courtFloor.obstacleTag') : lm.type})
                              </option>
                            ))}
                          </select>
                          {selectedLandmark && (
                            <div className="space-y-2">
                              <div className="flex items-center gap-2">
                                <input
                                  value={selectedLandmark.label}
                                  maxLength={64}
                                  className={fieldStyle}
                                  onChange={(e) =>
                                    editLandmark(selectedLandmark.id, { label: e.target.value })
                                  }
                                />
                                <button
                                  type="button"
                                  aria-label={t('lessorExtra.courtFloor.deleteLandmarkAria')}
                                  onClick={() => removeLandmark(selectedLandmark.id)}
                                  className="grid h-9 w-9 shrink-0 cursor-pointer place-items-center rounded-xl border border-rose-200 text-rose-600 hover:bg-rose-50"
                                >
                                  <Trash2 size={14} />
                                </button>
                              </div>
                              <div className="grid grid-cols-2 gap-2">
                                <MeterField
                                  label={t('lessorExtra.courtFloor.offsetLeftLabel')}
                                  cm={selectedLandmark.xCm}
                                  onChange={(xCm) => editLandmark(selectedLandmark.id, { xCm })}
                                />
                                <MeterField
                                  label={t('lessorExtra.courtFloor.offsetTopLabel')}
                                  cm={selectedLandmark.yCm}
                                  onChange={(yCm) => editLandmark(selectedLandmark.id, { yCm })}
                                />
                                <MeterField
                                  label={t('lessorExtra.courtFloor.dimWidthShort')}
                                  cm={selectedLandmark.widthCm}
                                  min={0.25}
                                  onChange={(widthCm) => editLandmark(selectedLandmark.id, { widthCm })}
                                />
                                <MeterField
                                  label={t('lessorExtra.courtFloor.dimLengthShort')}
                                  cm={selectedLandmark.lengthCm}
                                  min={0.25}
                                  onChange={(lengthCm) =>
                                    editLandmark(selectedLandmark.id, { lengthCm })
                                  }
                                />
                              </div>
                            </div>
                          )}
                        </div>
                      )}
                    </section>

                    <button
                      type="button"
                      onClick={() => setStep('COURTS')}
                      className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-[#0F172A] py-2.5 text-xs font-bold text-white transition hover:bg-[#16422C]"
                    >
                      <span>{t('lessorExtra.courtFloor.nextStep2Btn')}</span>
                      <ArrowRight size={14} />
                    </button>
                  </div>
                )}

                {/* ================= STEP 2: FULL PER-COURT CRUD ================= */}
                {step === 'COURTS' && (
                  <div className="space-y-3">
                    {/* 2A: LIST + ADD NEW COURT */}
                    <section aria-label={t('lessorExtra.courtFloor.courtsListSectionAria')} className="space-y-3 rounded-2xl border border-[#D4E2D9] bg-white p-4 shadow-2xs">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <h3 className="text-sm font-bold text-[#163D2D]">
                            {t('lessorExtra.courtFloor.courtsListHeading', { count: units.length })}
                          </h3>
                          <p className="text-[11px] text-[#537064]">
                            {t('lessorExtra.courtFloor.courtsListHint')}
                          </p>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={addingUnits || Boolean(busyUnitId)}
                            onClick={() => void handleAddUnits(true)}
                            className="inline-flex h-8 cursor-pointer items-center gap-1 rounded-xl bg-[#16422C] px-3 text-xs font-bold text-white shadow-xs transition hover:bg-[#0F172A] disabled:opacity-50"
                          >
                            <Plus size={14} />
                            {addingUnits ? t('lessorExtra.courtFloor.addingUnitBtn') : t('lessorExtra.courtFloor.addOneUnitBtn')}
                          </button>
                          <button
                            type="button"
                            onClick={() => setAddPanelOpen((v) => !v)}
                            className="inline-flex h-8 cursor-pointer items-center gap-1 rounded-xl border border-[#D4E2D9] bg-[#F7FAF8] px-2.5 text-[11px] font-bold text-[#16422C] transition hover:bg-[#E7F3EC]"
                          >
                            {addPanelOpen ? t('lessorExtra.courtFloor.hideBatchBtn') : t('lessorExtra.courtFloor.showBatchBtn')}
                          </button>
                        </div>
                      </div>

                      {/* Batch / Custom Add Drawer */}
                      {addPanelOpen && (
                        <div className="space-y-2.5 rounded-xl border border-[#CDE0D4] bg-[#F4FAF6] p-3">
                          <div className="grid grid-cols-2 gap-2">
                            <label className="space-y-1">
                              <span className="block text-[10.5px] font-semibold text-[#476153]">{t('lessorExtra.courtFloor.batchCountLabel')}</span>
                              <input
                                type="number"
                                min={1}
                                max={20}
                                value={addUnitsCount}
                                onChange={(e) => setAddUnitsCount(Number(e.target.value) || 1)}
                                className={fieldStyle}
                              />
                            </label>
                            <label className="space-y-1">
                              <span className="block text-[10.5px] font-semibold text-[#476153]">{t('lessorExtra.courtFloor.batchPrefixLabel')}</span>
                              <input
                                value={addUnitsPrefix}
                                maxLength={12}
                                onChange={(e) => setAddUnitsPrefix(e.target.value)}
                                placeholder="SAN / VIP"
                                className={fieldStyle}
                              />
                            </label>
                          </div>
                          <div className="grid grid-cols-2 gap-2">
                            <label className="space-y-1">
                              <span className="block text-[10.5px] font-semibold text-[#476153]">{t('lessorExtra.courtFloor.batchSubtypeLabel')}</span>
                              <select
                                value={addDefaultSubtype}
                                onChange={(e) => setAddDefaultSubtype(e.target.value)}
                                className={fieldStyle}
                              >
                                {sportSubtypes.map((sp) => (
                                  <option key={sp.code} value={sp.code}>
                                    {sp.shortTag} ({asMetres(sp.widthCm)}×{asMetres(sp.lengthCm)}m)
                                  </option>
                                ))}
                              </select>
                            </label>
                            <label className="space-y-1">
                              <span className="block text-[10.5px] font-semibold text-[#476153]">{t('lessorExtra.courtFloor.batchTierLabel')}</span>
                              <select
                                value={addDefaultTier}
                                onChange={(e) => setAddDefaultTier(e.target.value)}
                                className={fieldStyle}
                              >
                                {COURT_TIER_OPTIONS.map((opt) => (
                                  <option key={opt.code} value={opt.code}>
                                    {t(`lessorExtra.courtFloor.tiers.${opt.code}`, { defaultValue: opt.label })}
                                  </option>
                                ))}
                              </select>
                            </label>
                          </div>
                          <div className="flex justify-end gap-2">
                            <button
                              type="button"
                              onClick={() => setAddPanelOpen(false)}
                              className={actionStyle}
                            >
                              {t('lessorExtra.courtFloor.closeBtn')}
                            </button>
                            <button
                              type="button"
                              disabled={addingUnits}
                              onClick={() => void handleAddUnits(false)}
                              className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-xl bg-[#16422C] px-3.5 text-xs font-bold text-white hover:bg-[#0F172A] disabled:opacity-50"
                            >
                              <Plus size={14} />
                              {addingUnits ? t('lessorExtra.courtFloor.creatingBatchBtn') : t('lessorExtra.courtFloor.createBatchBtn', { count: addUnitsCount })}
                            </button>
                          </div>
                        </div>
                      )}

                      {/* Search & Status Filter Strip */}
                      {units.length > 4 && (
                        <div className="flex flex-wrap items-center gap-1.5">
                          <div className="relative min-w-[140px] flex-1">
                            <Search size={13} className="pointer-events-none absolute left-2.5 top-2.5 text-[#537064]" />
                            <input
                              value={courtQuery}
                              onChange={(e) => setCourtQuery(e.target.value)}
                              placeholder={t('lessorExtra.courtFloor.searchPlaceholder')}
                              className="h-8 w-full rounded-lg border border-[#DCE8E0] bg-[#FAFDFB] pl-8 pr-2 text-xs font-medium text-[#163D2D] focus:border-[#16422C] focus:outline-none"
                            />
                          </div>
                          <div className="flex flex-wrap gap-1 text-[10.5px] font-bold">
                            {(
                              [
                                { id: 'ALL', label: t('lessorExtra.courtFloor.filterAll', { count: units.length }) },
                                { id: 'ACTIVE', label: t('lessorExtra.courtFloor.filterActive', { count: activeUnitCount }) },
                                ...(maintenanceUnitCount > 0
                                  ? [{ id: 'MAINTENANCE', label: t('lessorExtra.courtFloor.filterMaintenance', { count: maintenanceUnitCount }) }]
                                  : []),
                                ...(analysis.invalidIds.size > 0
                                  ? [{ id: 'ISSUES', label: t('lessorExtra.courtFloor.filterIssues', { count: analysis.invalidIds.size }) }]
                                  : []),
                              ] as { id: CourtFilterMode; label: string }[]
                            ).map((tab) => (
                              <button
                                key={tab.id}
                                type="button"
                                onClick={() => setCourtFilter(tab.id)}
                                className={`cursor-pointer rounded-lg px-2 py-1 transition ${
                                  courtFilter === tab.id
                                    ? 'bg-[#16422C] text-white'
                                    : 'bg-[#F3F8F5] text-[#476153] hover:bg-[#E4EFE8]'
                                }`}
                              >
                                {tab.label}
                              </button>
                            ))}
                          </div>
                        </div>
                      )}

                      {/* Interactive Small-Court Card List with Add / Edit / Maintenance / Delete */}
                      <div className="max-h-64 space-y-1.5 overflow-y-auto pr-0.5">
                        {filteredUnits.map((u) => {
                          const p = draft.placements.find((item) => item.unitId === u.id);
                          const isSel = selectedId === u.id;
                          const isMaint = unitStatuses.get(u.id) === 'MAINTENANCE';
                          const hasInvalid = analysis.invalidIds.has(u.id);
                          const isConfirmDelete = deleteTargetId === u.id;
                          const isBusy = busyUnitId === u.id;
                          const subtype = p?.courtType
                            ? findCourtSubtypeSpec(listing?.sportCode, p.courtType)
                            : null;

                          return (
                            <div
                              key={u.id}
                              className={`rounded-xl border transition ${
                                isConfirmDelete
                                  ? 'border-rose-300 bg-rose-50/70'
                                  : isSel
                                    ? 'border-[#16422C] bg-[#EEF7F0] ring-1 ring-[#16422C]/25'
                                    : hasInvalid
                                      ? 'border-rose-300 bg-rose-50/50'
                                      : isMaint
                                        ? 'border-amber-200 bg-amber-50/40'
                                        : 'border-[#E2ECE6] bg-white hover:border-[#BFD6C8]'
                              }`}
                            >
                              <div className="flex items-center justify-between gap-2 px-2.5 py-2">
                                <button
                                  type="button"
                                  onClick={() => setSelectedId(u.id)}
                                  className="flex min-w-0 flex-1 cursor-pointer items-center gap-2.5 text-left"
                                >
                                  <span
                                    aria-hidden="true"
                                    className={`h-2.5 w-2.5 shrink-0 rounded-full ${
                                      hasInvalid
                                        ? 'bg-rose-500'
                                        : isMaint
                                          ? 'bg-amber-500'
                                          : 'bg-[#29734D]'
                                    }`}
                                  />
                                  <div className="min-w-0 flex-1">
                                    <div className="flex flex-wrap items-center gap-1.5">
                                      <span className="truncate text-xs font-bold text-[#163D2D]">
                                        {p?.label ?? courtDisplayName(u.unitNumber)}
                                      </span>
                                      <span className="rounded bg-[#E5EFE9] px-1.5 py-0.5 font-mono text-[10px] font-bold text-[#16422C]">
                                        {u.unitNumber}
                                      </span>
                                      {p?.tier === 'VIP' && (
                                        <span className="rounded-full bg-amber-100 px-1.5 py-0.5 text-[9.5px] font-bold text-amber-900">
                                          VIP
                                        </span>
                                      )}
                                      {isMaint && (
                                        <span className="rounded-full bg-amber-100 px-1.5 py-0.5 text-[9.5px] font-bold text-amber-900">
                                          {t('lessorExtra.courtFloor.maintenanceBadge')}
                                        </span>
                                      )}
                                    </div>
                                    <div className="truncate text-[10.5px] text-[#537064] tabular-nums">
                                      {subtype ? subtype.shortTag : t('lessorExtra.courtFloor.standardSubtypeFallback')} ·{' '}
                                      {p ? `${asMetres(p.widthCm)}×${asMetres(p.lengthCm)}m` : t('lessorExtra.courtFloor.notPlacedOnMap')}
                                      {p?.zoneName ? ` · ${p.zoneName}` : ''}
                                    </div>
                                  </div>
                                </button>

                                {/* Per-Court Direct Action Toolbar (Labeled Buttons) */}
                                <div className="flex flex-wrap shrink-0 items-center gap-1.5">
                                  <button
                                    type="button"
                                    title={t('lessorExtra.courtFloor.editUnitTitle', { unitNumber: u.unitNumber })}
                                    aria-label={t('lessorExtra.courtFloor.editUnitAria', { unitNumber: u.unitNumber })}
                                    onClick={() => focusCourtEditor(u.id)}
                                    className="inline-flex h-8 cursor-pointer items-center gap-1 rounded-lg border border-[#D4E2D9] bg-white px-2.5 text-[11px] font-bold text-[#16422C] transition hover:bg-[#E7F3EC]"
                                  >
                                    <Pencil size={12} />
                                    <span>{t('lessorExtra.courtFloor.editBtn')}</span>
                                  </button>
                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    title={isMaint ? t('lessorExtra.courtFloor.resumeUnitTitle', { unitNumber: u.unitNumber }) : t('lessorExtra.courtFloor.pauseUnitTitle', { unitNumber: u.unitNumber })}
                                    aria-label={isMaint ? t('lessorExtra.courtFloor.resumeUnitAria', { unitNumber: u.unitNumber }) : t('lessorExtra.courtFloor.pauseUnitAria', { unitNumber: u.unitNumber })}
                                    onClick={() => void handleToggleUnitStatus(u.id)}
                                    className={`inline-flex h-8 cursor-pointer items-center gap-1 rounded-lg border px-2.5 text-[11px] font-bold transition disabled:opacity-45 ${
                                      isMaint
                                        ? 'border-amber-300 bg-amber-100 text-amber-900 hover:bg-amber-200'
                                        : 'border-[#D4E2D9] bg-white text-[#476153] hover:bg-amber-50 hover:text-amber-800'
                                    }`}
                                  >
                                    {isMaint ? <PlayCircle size={12} /> : <PauseCircle size={12} />}
                                    <span>{isMaint ? t('lessorExtra.courtFloor.resumeBtn') : t('lessorExtra.courtFloor.pauseBtn')}</span>
                                  </button>
                                  <button
                                    type="button"
                                    disabled={isBusy || units.length <= 1}
                                    title={
                                      units.length <= 1
                                        ? t('lessorExtra.courtFloor.minOneCourtHint')
                                        : t('lessorExtra.courtFloor.deleteUnitTitle', { unitNumber: u.unitNumber })
                                    }
                                    aria-label={t('lessorExtra.courtFloor.deleteUnitAria', { unitNumber: u.unitNumber })}
                                    onClick={() => setDeleteTargetId(isConfirmDelete ? null : u.id)}
                                    className="inline-flex h-8 cursor-pointer items-center gap-1 rounded-lg border border-rose-300 bg-rose-50 px-2.5 text-[11px] font-bold text-[#BE123C] transition hover:bg-rose-100 disabled:cursor-not-allowed disabled:opacity-35"
                                  >
                                    <Trash2 size={12} />
                                    <span>{t('lessorExtra.courtFloor.deleteBtn')}</span>
                                  </button>
                                </div>
                              </div>

                              {/* Safe Inline Delete / Retire Confirmation */}
                              {isConfirmDelete && (
                                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-rose-200 bg-rose-50 px-3 py-2.5">
                                  <p className="text-xs font-semibold text-rose-950">
                                    {t('lessorExtra.courtFloor.confirmDeleteInline', { unitNumber: u.unitNumber })}
                                  </p>
                                  <div className="flex items-center gap-2">
                                    <button
                                      type="button"
                                      disabled={isBusy}
                                      onClick={() => setDeleteTargetId(null)}
                                      className="inline-flex min-h-8 cursor-pointer items-center rounded-lg border border-rose-300 bg-white px-3 text-xs font-bold text-[#163D2D] hover:bg-rose-50"
                                    >
                                      {t('lessorExtra.courtFloor.cancelBtn')}
                                    </button>
                                    <button
                                      type="button"
                                      disabled={isBusy}
                                      onClick={() => void handleRetireUnit(u.id)}
                                      style={{
                                        backgroundColor: '#be123c',
                                        color: '#ffffff',
                                        borderColor: '#9f1239',
                                      }}
                                      className="inline-flex min-h-8 cursor-pointer items-center justify-center rounded-lg border px-3.5 text-xs font-bold shadow-xs transition hover:opacity-90 disabled:opacity-50"
                                    >
                                      {isBusy ? t('lessorExtra.courtFloor.deletingBtn') : t('lessorExtra.courtFloor.confirmDeleteBtn')}
                                    </button>
                                  </div>
                                </div>
                              )}
                            </div>
                          );
                        })}

                        {filteredUnits.length === 0 && (
                          <p className="rounded-xl border border-dashed border-[#D4E2D9] py-4 text-center text-xs text-[#537064]">
                            {t('lessorExtra.courtFloor.emptyFilter')}
                          </p>
                        )}
                      </div>
                    </section>

                    {/* 2B: SELECTED COURT FULL EDITOR PANEL */}
                    {selected && selectedUnit ? (
                      <section
                        ref={courtEditPanelRef}
                        aria-label={t('lessorExtra.courtFloor.inspectorSectionAria')}
                        className="space-y-3 rounded-2xl border border-[#D4E2D9] bg-white p-4 shadow-2xs"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#EDF3EF] pb-2.5">
                          <div>
                            <h3 className="text-sm font-bold text-[#163D2D]">
                              {t('lessorExtra.courtFloor.editSpecsHeading')}{' '}
                              <span className="text-[#16422C]">{selected.label}</span>
                            </h3>
                            <p className="text-[11px] text-[#537064]">
                              {t('lessorExtra.courtFloor.physicalCodePrefix')}{' '}
                              <strong className="font-mono">{selectedUnit.unitNumber}</strong> ·{' '}
                              {unitStatuses.get(selectedUnit.id) === 'MAINTENANCE'
                                ? t('lessorExtra.courtFloor.statusMaintenance')
                                : t('lessorExtra.courtFloor.statusActive')}
                            </p>
                          </div>
                          <span className="rounded-full bg-[#EEF7F0] px-2.5 py-0.5 text-[11px] font-bold text-[#16422C] tabular-nums">
                            {asMetres(selected.widthCm)} × {asMetres(selected.lengthCm)} m
                          </span>
                        </div>

                        {/* Inline Code & Display Name */}
                        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                          <div className="space-y-1">
                            <span className="block text-[11px] font-semibold text-[#476153]">
                              {t('lessorExtra.courtFloor.unitCodeLabel')}
                            </span>
                            <div className="flex gap-1.5">
                              <input
                                value={editingCodeValue}
                                maxLength={20}
                                onChange={(e) => setEditingCodeValue(e.target.value)}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') {
                                    e.preventDefault();
                                    void handleRenameUnitCode(selectedUnit.id);
                                  }
                                }}
                                placeholder="SAN_01"
                                className={`${fieldStyle} font-mono uppercase`}
                              />
                              <button
                                type="button"
                                disabled={
                                  busyUnitId === selectedUnit.id ||
                                  !editingCodeValue.trim() ||
                                  editingCodeValue.trim().toUpperCase().replace(/\s+/g, '_') === selectedUnit.unitNumber
                                }
                                onClick={() => void handleRenameUnitCode(selectedUnit.id)}
                                title={t('lessorExtra.courtFloor.renameBtnTitle')}
                                className="inline-flex h-9 shrink-0 cursor-pointer items-center gap-1 rounded-xl bg-[#16422C] px-2.5 text-[11px] font-bold text-white transition hover:bg-[#0F172A] disabled:cursor-not-allowed disabled:bg-[#D5E1D9] disabled:text-[#537064]"
                              >
                                <Check size={13} /> {t('lessorExtra.courtFloor.renameBtn')}
                              </button>
                            </div>
                          </div>

                          <label className="block space-y-1">
                            <span className="block text-[11px] font-semibold text-[#476153]">{t('lessorExtra.courtFloor.displayNameLabel')}</span>
                            <input
                              value={selected.label}
                              maxLength={48}
                              className={fieldStyle}
                              onChange={(e) => editPlacement(selected.unitId, { label: e.target.value })}
                            />
                          </label>
                        </div>

                        {/* Standard Subtypes + Apply All */}
                        <div className="space-y-1.5">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-semibold text-[#476153]">{t('lessorExtra.courtFloor.subtypeHeading')}</span>
                            <button
                              type="button"
                              onClick={() =>
                                applySubtypeToAllCourts(selected.courtType ?? sportSubtypes[0].code)
                              }
                              className="cursor-pointer text-[11px] font-bold text-[#0E4F7E] hover:underline"
                            >
                              {t('lessorExtra.courtFloor.applySubtypeAllBtn', { count: units.length })}
                            </button>
                          </div>
                          <div className="space-y-1.5">
                            {sportSubtypes.map((spec) => {
                              const active = (selected.courtType ?? sportSubtypes[0].code) === spec.code;
                              return (
                                <button
                                  key={spec.code}
                                  type="button"
                                  onClick={() => applySubtypeToCourt(selected.unitId, spec.code)}
                                  className={`w-full cursor-pointer rounded-xl border p-2.5 text-left transition ${
                                    active
                                      ? 'border-[#16422C] bg-[#EEF7F0] ring-1 ring-[#16422C]/20'
                                      : 'border-[#E2ECE6] bg-[#FAFDFB] hover:border-[#B6D0C0]'
                                  }`}
                                >
                                  <div className="flex items-center justify-between gap-2">
                                    <span className="text-xs font-bold text-[#163D2D]">{spec.name}</span>
                                    <span className="shrink-0 rounded-full bg-white px-2 py-0.5 text-[10px] font-bold text-[#16422C] tabular-nums">
                                      {asMetres(spec.widthCm)}×{asMetres(spec.lengthCm)}m
                                    </span>
                                  </div>
                                  <p className="mt-0.5 text-[11px] text-[#537064]">{spec.description}</p>
                                </button>
                              );
                            })}
                          </div>
                        </div>

                        {/* Direct Dimension Edit + Tier */}
                        <div className="grid grid-cols-2 gap-2.5">
                          <MeterField
                            label={t('lessorExtra.courtFloor.courtWidthLabel')}
                            cm={selected.widthCm}
                            min={0.25}
                            onChange={(widthCm) => editPlacement(selected.unitId, { widthCm })}
                          />
                          <MeterField
                            label={t('lessorExtra.courtFloor.courtLengthLabel')}
                            cm={selected.lengthCm}
                            min={0.25}
                            onChange={(lengthCm) => editPlacement(selected.unitId, { lengthCm })}
                          />
                        </div>

                        <div className="space-y-1.5">
                          <span className="block text-xs font-semibold text-[#476153]">{t('lessorExtra.courtFloor.tierHeading')}</span>
                          <div className="flex flex-wrap gap-1.5">
                            {COURT_TIER_OPTIONS.map((opt) => {
                              const active = (selected.tier ?? 'STANDARD') === opt.code;
                              return (
                                <button
                                  key={opt.code}
                                  type="button"
                                  onClick={() =>
                                    editPlacement(selected.unitId, {
                                      tier: opt.code,
                                      zoneName: selected.zoneName || opt.defaultZoneName,
                                    })
                                  }
                                  className={`cursor-pointer rounded-full border px-2.5 py-1 text-[11px] font-semibold transition ${
                                    active
                                      ? 'border-[#16422C] bg-[#16422C] text-white'
                                      : 'border-[#D4E4DA] bg-[#F6FAF7] text-[#476153] hover:bg-[#EDF5EF]'
                                  }`}
                                >
                                  {t(`lessorExtra.courtFloor.tiers.${opt.code}`, { defaultValue: opt.label })}
                                </button>
                              );
                            })}
                          </div>
                        </div>

                        <div className="grid grid-cols-2 gap-2.5">
                          <label className="block space-y-1">
                            <span className="block text-[11px] font-semibold text-[#476153]">{t('lessorExtra.courtFloor.zoneLabel')}</span>
                            <input
                              value={selected.zoneName ?? ''}
                              maxLength={64}
                              placeholder={t('lessorExtra.courtFloor.zonePlaceholder')}
                              className={fieldStyle}
                              onChange={(e) => editPlacement(selected.unitId, { zoneName: e.target.value })}
                            />
                          </label>
                          <label className="block space-y-1">
                            <span className="block text-[11px] font-semibold text-[#476153]">{t('lessorExtra.courtFloor.surfaceSpecLabel')}</span>
                            <input
                              value={selected.surfaceSpec ?? ''}
                              maxLength={96}
                              placeholder={t('lessorExtra.courtFloor.surfaceSpecPlaceholder')}
                              className={fieldStyle}
                              onChange={(e) => editPlacement(selected.unitId, { surfaceSpec: e.target.value })}
                            />
                          </label>
                        </div>

                        <div className="space-y-1">
                          <span className="block text-[11px] font-semibold text-[#476153]">{t('lessorExtra.courtFloor.featuresHeading')}</span>
                          <div className="flex flex-wrap gap-1">
                            {courtFeatures.map((feat) => {
                              const active = (selected.features ?? []).includes(feat);
                              return (
                                <button
                                  key={feat}
                                  type="button"
                                  onClick={() => toggleCourtFeature(selected.unitId, feat)}
                                  className={`cursor-pointer rounded-full border px-2 py-0.5 text-[10.5px] font-semibold transition ${
                                    active
                                      ? 'border-[#16422C] bg-[#16422C] text-white'
                                      : 'border-[#D4E4DA] bg-[#F6FAF7] text-[#476153]'
                                  }`}
                                >
                                  {feat}
                                </button>
                              );
                            })}
                          </div>
                        </div>

                        <label className="block space-y-1">
                          <span className="block text-[11px] font-semibold text-[#476153]">{t('lessorExtra.courtFloor.positionNoteLabel')}</span>
                          <input
                            value={selected.positionNote ?? ''}
                            maxLength={200}
                            placeholder={t('lessorExtra.courtFloor.positionNotePlaceholder')}
                            className={fieldStyle}
                            onChange={(e) => editPlacement(selected.unitId, { positionNote: e.target.value })}
                          />
                        </label>

                        {/* Direct Actions Inside Selected Court Inspector */}
                        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#EDF3EF] pt-3">
                          <button
                            type="button"
                            disabled={busyUnitId === selectedUnit.id}
                            onClick={() => void handleToggleUnitStatus(selectedUnit.id)}
                            className={actionStyle}
                          >
                            {unitStatuses.get(selectedUnit.id) === 'MAINTENANCE' ? (
                              <>
                                <PlayCircle size={13} /> {t('lessorExtra.courtFloor.resumeUnitBtn', { unitNumber: selectedUnit.unitNumber })}
                              </>
                            ) : (
                              <>
                                <PauseCircle size={13} /> {t('lessorExtra.courtFloor.pauseUnitBtn', { unitNumber: selectedUnit.unitNumber })}
                              </>
                            )}
                          </button>
                          <button
                            type="button"
                            disabled={busyUnitId === selectedUnit.id || units.length <= 1}
                            onClick={() => {
                              setDeleteTargetId(selectedUnit.id);
                            }}
                            style={{
                              backgroundColor: '#fff1f2',
                              color: '#be123c',
                              borderColor: '#fda4af',
                            }}
                            className="inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-xl border px-3 text-xs font-bold transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40"
                          >
                            <Trash2 size={13} /> {t('lessorExtra.courtFloor.deleteCourtBtn', { unitNumber: selectedUnit.unitNumber })}
                          </button>
                        </div>
                        {deleteTargetId === selectedUnit.id && (
                          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2.5">
                            <p className="text-xs font-semibold text-rose-950">
                              {t('lessorExtra.courtFloor.confirmDeleteInspector', { unitNumber: selectedUnit.unitNumber })}
                            </p>
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                disabled={busyUnitId === selectedUnit.id}
                                onClick={() => setDeleteTargetId(null)}
                                className="inline-flex min-h-8 cursor-pointer items-center rounded-lg border border-rose-300 bg-white px-3 text-xs font-bold text-[#163D2D]"
                              >
                                {t('lessorExtra.courtFloor.cancelBtn')}
                              </button>
                              <button
                                type="button"
                                disabled={busyUnitId === selectedUnit.id}
                                onClick={() => void handleRetireUnit(selectedUnit.id)}
                                style={{
                                  backgroundColor: '#be123c',
                                  color: '#ffffff',
                                  borderColor: '#9f1239',
                                }}
                                className="inline-flex min-h-8 cursor-pointer items-center rounded-lg border px-3.5 text-xs font-bold shadow-xs"
                              >
                                {busyUnitId === selectedUnit.id ? t('lessorExtra.courtFloor.deletingBtn') : t('lessorExtra.courtFloor.confirmDeleteBtn')}
                              </button>
                            </div>
                          </div>
                        )}
                      </section>
                    ) : (
                      selectedUnit && (
                        <button type="button" onClick={addMissingPlacement} className={`${actionStyle} w-full`}>
                          <Plus size={14} /> {t('lessorExtra.courtFloor.placeUnitOnMapBtn', { unitNumber: selectedUnit.unitNumber })}
                        </button>
                      )
                    )}

                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => setStep('LAND')}
                        className={`${actionStyle} flex-1`}
                      >
                        {t('lessorExtra.courtFloor.backStep1Btn')}
                      </button>
                      <button
                        type="button"
                        onClick={() => setStep('ARRANGE')}
                        className="flex flex-[2] cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-[#0F172A] py-2.5 text-xs font-bold text-white transition hover:bg-[#16422C]"
                      >
                        <span>{t('lessorExtra.courtFloor.nextStep3Btn')}</span>
                      </button>
                    </div>
                  </div>
                )}

                {/* ================= STEP 3: ARRANGE SMALL COURTS ON LAND ================= */}
                {step === 'ARRANGE' && (
                  <div className="space-y-3">
                    <section aria-label={t('lessorExtra.courtFloor.arrangeSectionAria')} className="space-y-3 rounded-2xl border border-[#D4E2D9] bg-white p-4 shadow-2xs">
                      <h3 className="text-sm font-bold">{t('lessorExtra.courtFloor.step3Heading')}</h3>
                      <p className="text-[11px] text-[#537064]">
                        {t('lessorExtra.courtFloor.step3Hint')}
                      </p>

                      <button
                        type="button"
                        onClick={smartArrangeAvoidingObstacles}
                        disabled={!validSurface}
                        className="flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-[#16422C]/30 bg-[#EEF7F0] py-2.5 text-xs font-bold text-[#16422C] transition hover:bg-[#DFEFE4]"
                      >
                        <Sparkles size={14} />
                        {t('lessorExtra.courtFloor.smartArrangeBtn')}
                      </button>

                      <div className="flex items-end gap-2">
                        <label className="min-w-0 flex-1 space-y-1">
                          <span className="block text-[11px] font-semibold text-[#476153]">{t('lessorExtra.courtFloor.columnsLabel')}</span>
                          <select
                            value={columns}
                            onChange={(event) => setColumns(Number(event.target.value))}
                            className={fieldStyle}
                          >
                            {Array.from({ length: Math.max(1, units.length) }, (_, i) => (
                              <option key={i + 1} value={i + 1}>
                                {t('lessorExtra.courtFloor.columnsOption', { count: i + 1 })}
                              </option>
                            ))}
                          </select>
                        </label>
                        <button type="button" onClick={arrangeGrid} disabled={!validSurface} className={actionStyle}>
                          <Grid2X2 aria-hidden="true" size={14} /> {t('lessorExtra.courtFloor.arrangeGridBtn')}
                        </button>
                      </div>

                      <div className="space-y-1.5 border-t border-[#E6EEE8] pt-2.5">
                        <span className="block text-[11px] font-semibold text-[#476153]">{t('lessorExtra.courtFloor.archetypesHeading')}</span>
                        <div className="flex flex-wrap gap-1.5">
                          {VENUE_FLOOR_ARCHETYPES.map((arch) => {
                            const isArch = draft.archetype === arch.id;
                            return (
                              <button
                                key={arch.id}
                                type="button"
                                onClick={() => {
                                  const preset = buildVenueArchetypeDraft(units, arch.id);
                                  const prevMap = new Map(draft.placements.map((p) => [p.unitId, p]));
                                  setDraft({
                                    ...draft,
                                    ...preset,
                                    archetype: arch.id,
                                    version: draft.version,
                                    placements: preset.placements.map((p) => {
                                      const prev = prevMap.get(p.unitId);
                                      return {
                                        ...p,
                                        zoneName: prev?.zoneName,
                                        surfaceSpec: prev?.surfaceSpec,
                                        features: prev?.features,
                                        positionNote: prev?.positionNote,
                                        courtType: prev?.courtType,
                                        tier: prev?.tier,
                                      };
                                    }),
                                  });
                                }}
                                className={`cursor-pointer rounded-full border px-2.5 py-1 text-[11px] font-semibold transition ${
                                  isArch
                                    ? 'border-[#16422C] bg-[#16422C] text-white'
                                    : 'border-[#D4E4DA] bg-[#F6FAF7] text-[#16422C] hover:bg-[#E7F3EC]'
                                }`}
                              >
                                {t(`lessorExtra.courtFloor.archetypes.${arch.id}`, { defaultValue: arch.label })}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    </section>

                    <section aria-label={t('lessorExtra.courtFloor.selectedPosSectionAria')} className="space-y-3 rounded-2xl border border-[#D4E2D9] bg-white p-4 shadow-2xs">
                      <div className="flex items-center justify-between gap-2">
                        <h3 className="text-sm font-bold">{t('lessorExtra.courtFloor.selectedPosHeading')}</h3>
                        <select
                          value={selectedId ?? ''}
                          onChange={(e) => setSelectedId(e.target.value)}
                          className="h-8 rounded-lg border border-[#D4E2D9] bg-white px-2 text-xs font-bold text-[#163D2D]"
                        >
                          {units.map((u) => (
                            <option key={u.id} value={u.id}>
                              {u.unitNumber}
                            </option>
                          ))}
                        </select>
                      </div>

                      {selected ? (
                        <>
                          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-[#F6FAF7] p-2.5 text-xs">
                            <div>
                              <div className="font-bold text-[#163D2D]">{selected.label}</div>
                              <div className="text-[11px] text-[#537064] tabular-nums">
                                {asMetres(selected.widthCm)} × {asMetres(selected.lengthCm)} m · {t('lessorExtra.courtFloor.rotationLabel')}{' '}
                                <strong>{selected.rotationDeg ?? 0}°</strong>
                              </div>
                            </div>
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => rotateSelectedCourt(selected.unitId, -15)}
                                className={`${actionStyle} min-h-8 px-2`}
                                title={t('lessorExtra.courtFloor.rotateCcwTitle')}
                              >
                                <RotateCcw size={12} /> -15°
                              </button>
                              <button
                                type="button"
                                onClick={() => rotateSelectedCourt(selected.unitId, 15)}
                                className={`${actionStyle} min-h-8 px-2`}
                                title={t('lessorExtra.courtFloor.rotateCwTitle')}
                              >
                                <RotateCw size={12} /> +15°
                              </button>
                              <button
                                type="button"
                                onClick={() => rotateSelectedCourt(selected.unitId, 90)}
                                className={`${actionStyle} min-h-8 px-2`}
                                title={t('lessorExtra.courtFloor.rotate90Title')}
                              >
                                +90°
                              </button>
                            </div>
                          </div>

                          {/* 0–360° Free-Angle Slider, Exact Input & Presets */}
                          <div className="space-y-2 rounded-xl border border-[#E4EFE8] bg-[#FAFDFB] p-3">
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-[11px] font-semibold text-[#476153]">
                                {t('lessorExtra.courtFloor.freeRotateLabel')}
                              </span>
                              <div className="flex items-center gap-1">
                                <input
                                  type="number"
                                  min={-360}
                                  max={360}
                                  step={1}
                                  value={selected.rotationDeg ?? 0}
                                  onChange={(e) => setCourtRotation(selected.unitId, Number(e.target.value))}
                                  className="h-7 w-16 rounded-lg border border-[#D4E2D9] bg-white px-2 text-right text-xs font-bold tabular-nums text-[#163D2D]"
                                />
                                <span className="text-xs font-bold text-[#537064]">°</span>
                              </div>
                            </div>
                            <input
                              type="range"
                              min={0}
                              max={360}
                              step={1}
                              aria-label={t('lessorExtra.courtFloor.rotateSliderAria')}
                              value={normalizeAngle360(selected.rotationDeg ?? 0)}
                              onChange={(e) => setCourtRotation(selected.unitId, Number(e.target.value))}
                              className="w-full cursor-pointer accent-[#16422C]"
                            />
                            <div className="flex flex-wrap gap-1">
                              {[
                                { deg: 0, label: t('lessorExtra.courtFloor.angle0Label') },
                                { deg: 45, label: '45°' },
                                { deg: 90, label: t('lessorExtra.courtFloor.angle90Label') },
                                { deg: 135, label: '135°' },
                                { deg: 180, label: '180°' },
                                { deg: 225, label: '225°' },
                                { deg: 270, label: '270°' },
                                { deg: 315, label: '315°' },
                              ].map(({ deg, label }) => {
                                const active = normalizeAngle360(selected.rotationDeg ?? 0) === deg;
                                return (
                                  <button
                                    key={deg}
                                    type="button"
                                    onClick={() => setCourtRotation(selected.unitId, deg)}
                                    className={`cursor-pointer rounded-full border px-2 py-0.5 text-[10.5px] font-semibold transition ${
                                      active
                                        ? 'border-[#16422C] bg-[#16422C] text-white'
                                        : 'border-[#D4E4DA] bg-white text-[#476153] hover:bg-[#E7F3EC]'
                                    }`}
                                  >
                                    {label}
                                  </button>
                                );
                              })}
                            </div>
                          </div>

                          <div className="flex items-center justify-between gap-2 text-[11px] font-semibold text-[#476153]">
                            <span>{t('lessorExtra.courtFloor.nudgeLabel')}</span>
                            <div className="flex items-center gap-1">
                              <button type="button" aria-label={t('lessorExtra.courtFloor.nudgeLeftAria')} onClick={() => nudgeSelectedCourt(-50, 0)} className={`${actionStyle} min-h-8 px-2`}>
                                <ArrowLeft size={13} />
                              </button>
                              <button type="button" aria-label={t('lessorExtra.courtFloor.nudgeUpAria')} onClick={() => nudgeSelectedCourt(0, -50)} className={`${actionStyle} min-h-8 px-2`}>
                                <ArrowUp size={13} />
                              </button>
                              <button type="button" aria-label={t('lessorExtra.courtFloor.nudgeDownAria')} onClick={() => nudgeSelectedCourt(0, 50)} className={`${actionStyle} min-h-8 px-2`}>
                                <ArrowDown size={13} />
                              </button>
                              <button type="button" aria-label={t('lessorExtra.courtFloor.nudgeRightAria')} onClick={() => nudgeSelectedCourt(50, 0)} className={`${actionStyle} min-h-8 px-2`}>
                                <ArrowRight size={13} />
                              </button>
                            </div>
                          </div>

                          <div className="grid grid-cols-2 gap-2.5">
                            <MeterField
                              label={t('lessorExtra.courtFloor.offsetLeftLabel')}
                              cm={selected.xCm}
                              min={-250}
                              onChange={(xCm) => editPlacement(selected.unitId, { xCm })}
                            />
                            <MeterField
                              label={t('lessorExtra.courtFloor.offsetTopLabel')}
                              cm={selected.yCm}
                              min={-250}
                              onChange={(yCm) => editPlacement(selected.unitId, { yCm })}
                            />
                            <MeterField
                              label={t('lessorExtra.courtFloor.courtWidthShortLabel')}
                              cm={selected.widthCm}
                              min={0.25}
                              onChange={(widthCm) => editPlacement(selected.unitId, { widthCm })}
                            />
                            <MeterField
                              label={t('lessorExtra.courtFloor.courtLengthShortLabel')}
                              cm={selected.lengthCm}
                              min={0.25}
                              onChange={(lengthCm) => editPlacement(selected.unitId, { lengthCm })}
                            />
                          </div>
                        </>
                      ) : (
                        <button type="button" onClick={addMissingPlacement} className={actionStyle}>
                          {t('lessorExtra.courtFloor.placeOnFloorBtn')}
                        </button>
                      )}

                      <label className="block space-y-1 border-t border-[#E6EEE8] pt-2.5">
                        <span className="block text-[11px] font-semibold text-[#476153]">{t('lessorExtra.courtFloor.overviewNoteLabel')}</span>
                        <textarea
                          rows={2}
                          maxLength={400}
                          value={draft.venueModel?.overviewNote ?? ''}
                          placeholder={t('lessorExtra.courtFloor.overviewNotePlaceholder')}
                          className="w-full rounded-xl border border-[#D4E2D9] bg-white p-2.5 text-xs text-[#163D2D]"
                          onChange={(e) => updateVenueModel({ overviewNote: e.target.value })}
                        />
                      </label>
                    </section>

                    <button
                      type="button"
                      onClick={() => setStep('COURTS')}
                      className={`${actionStyle} w-full`}
                    >
                      {t('lessorExtra.courtFloor.backStep2Btn')}
                    </button>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        {/* STICKY FOOTER */}
        <footer className="z-20 flex flex-wrap items-center justify-between gap-2 border-t border-[#DCE8E0] bg-white px-4 py-3 sm:px-6">
          <p className={`min-w-0 flex-1 text-xs font-medium ${issue ? 'font-semibold text-rose-700' : 'text-[#537064]'}`}>
            {issue ? (
              issue
            ) : (
              <span className="inline-flex items-center gap-1.5 font-semibold text-[#16422C]">
                <CheckCircle2 size={15} />
                {t('lessorExtra.courtFloor.footerValidSummary', {
                  count: units.length,
                  dimensions: draft ? `${asMetres(draft.widthCm)}×${asMetres(draft.lengthCm)}m` : '',
                })}
                {draft?.version ? ` · ${t('lessorExtra.courtFloor.footerVersionTag', { version: draft.version })}` : ''}
              </span>
            )}
          </p>
          <div className="flex flex-wrap justify-end gap-2">
            <button
              type="button"
              onClick={() => setRequest((current) => current + 1)}
              disabled={saving || (!draft && !error)}
              className={actionStyle}
            >
              <RotateCcw aria-hidden="true" size={14} /> {t('lessorExtra.courtFloor.reloadBtn')}
            </button>
            <button
              type="button"
              onClick={save}
              disabled={saving || !draft || Boolean(analysis.blockingProblem) || !units.length}
              className="min-h-10 cursor-pointer rounded-xl bg-[#16422C] px-5 text-xs font-bold text-white shadow-xs transition hover:bg-[#0F172A] disabled:cursor-not-allowed disabled:opacity-50"
            >
              {saving ? t('lessorExtra.courtFloor.savingBtn') : t('lessorExtra.courtFloor.saveBtn')}
            </button>
          </div>
        </footer>
      </div>
    </dialog>
  );
}
