import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Ban,
  CheckCircle2,
  Compass,
  Grid2X2,
  Layers,
  Magnet,
  MapPin,
  PencilRuler,
  Plus,
  RotateCcw,
  RotateCw,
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
  suggestedFloor,
  VENUE_FLOOR_ARCHETYPES,
  type VenueFloorArchetype,
} from '@shared/components/court-floor/CourtFloorCanvas';
import {
  COURT_TIER_OPTIONS,
  findCourtSubtypeSpec,
  getCourtSubtypesForSport,
  getLandPlotPresets,
  rectsOverlap,
  smartPackPlacements,
} from '@shared/components/court-floor/sportCourtSpecs';

const fieldStyle =
  'min-h-10 w-full rounded-xl border border-[#DAE5DD] bg-white px-3 text-sm font-semibold tabular-nums text-[#163D2D] focus-visible:outline-[#398563]';
const actionStyle =
  'inline-flex min-h-9 cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-[#DAE5DD] bg-white px-3 text-xs font-semibold text-[#16422C] transition hover:bg-[#EDF5EF] disabled:opacity-50';

const ENVIRONMENT_OPTIONS: { id: VenueEnvironmentType; label: string }[] = [
  { id: 'INDOOR', label: 'Trong nhà (Kín)' },
  { id: 'COVERED_DOME', label: 'Mái che / Nhà vòm' },
  { id: 'OUTDOOR', label: 'Ngoài trời' },
];

const VENUE_AMENITY_PRESETS = [
  'Mái che toàn khu',
  'Đèn LED chống chói',
  'Phòng thay đồ & Tắm nóng lạnh',
  'Căng-tin & Nước mát',
  'Bãi đỗ ô tô miễn phí',
  'Tủ giữ đồ cá nhân',
  'Khu khán giả & Ghế chờ',
];

const COURT_FEATURE_PRESETS = [
  'Sân VIP',
  'Có mái che',
  'Điều hòa mát',
  'Đèn thi đấu',
  'Gần lễ tân',
  'Ít nắng chiều',
  'Gió tự nhiên',
  'Góc yên tĩnh',
];

const LANDMARK_PRESETS: { type: FloorLandmarkType; label: string; w: number; l: number }[] = [
  { type: 'OBSTACLE', label: 'Cột / Vùng đất khuyết', w: 400, l: 400 },
  { type: 'ENTRANCE', label: 'Lối vào chính', w: 420, l: 160 },
  { type: 'RECEPTION', label: 'Quầy Lễ Tân & Soát QR', w: 480, l: 180 },
  { type: 'CORRIDOR', label: 'Hành lang / Lối đi', w: 240, l: 900 },
  { type: 'CANTEEN', label: 'Căng-tin & Quầy Nước', w: 450, l: 240 },
  { type: 'LOCKER', label: 'Phòng Thay Đồ & WC', w: 460, l: 240 },
  { type: 'PARKING', label: 'Bãi Đỗ Xe', w: 600, l: 260 },
  { type: 'VIP_LOUNGE', label: 'Khu Ghế Chờ VIP', w: 460, l: 200 },
];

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
      <span className="block text-[11.5px] font-semibold text-[#40564A]">{label}</span>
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
        <span aria-hidden="true" className="pointer-events-none absolute right-2.5 top-2.5 text-xs text-[#537064]">
          m
        </span>
      </div>
    </label>
  );
}

function analyzeLayout(draft: CourtFloorDraft, unitCount: number) {
  const invalidIds = new Set<string>();
  let blockingProblem: string | null = null;
  let obstacleWarning: string | null = null;

  if ([draft.widthCm, draft.lengthCm].some((value) => value < 100 || value > 50_000)) {
    blockingProblem = 'Chiều rộng và chiều dài khu đất phải nằm trong khoảng 1–500 m.';
  } else if (draft.placements.length !== unitCount) {
    blockingProblem = `Hãy bố trí đủ tất cả ${unitCount} sân vật lý lên khu đất trước khi lưu.`;
  }

  const obstacles = (draft.landmarks ?? []).filter((lm) => lm.type === 'OBSTACLE');
  const names = new Set<string>();

  for (const [index, court] of draft.placements.entries()) {
    const label = court.label.trim();
    if (!label) {
      invalidIds.add(court.unitId);
      blockingProblem ??= 'Mỗi sân cần có tên hiển thị rõ ràng.';
    } else {
      const lower = label.toLocaleLowerCase('vi');
      if (names.has(lower)) {
        invalidIds.add(court.unitId);
        blockingProblem ??= `Tên hiển thị "${label}" đang bị trùng lặp trong cùng cụm sân.`;
      }
      names.add(lower);
    }

    if (court.widthCm < 25 || court.lengthCm < 25) {
      invalidIds.add(court.unitId);
      blockingProblem ??= `${label || 'Sân'} cần rộng và dài tối thiểu 0,25 m.`;
    }
    if (
      court.xCm < 0 ||
      court.yCm < 0 ||
      court.xCm + court.widthCm > draft.widthCm ||
      court.yCm + court.lengthCm > draft.lengthCm
    ) {
      invalidIds.add(court.unitId);
      blockingProblem ??= `${label || 'Một sân'} đang vượt ra ngoài ranh giới khu đất.`;
    }

    for (const other of draft.placements.slice(0, index)) {
      if (
        rectsOverlap(
          court.xCm,
          court.yCm,
          court.widthCm,
          court.lengthCm,
          other.xCm,
          other.yCm,
          other.widthCm,
          other.lengthCm
        )
      ) {
        invalidIds.add(court.unitId);
        invalidIds.add(other.unitId);
        blockingProblem ??= `${label} đang chồng lấn lên ${other.label}. Hãy kéo tách vị trí ra.`;
      }
    }

    for (const obs of obstacles) {
      if (
        rectsOverlap(
          court.xCm,
          court.yCm,
          court.widthCm,
          court.lengthCm,
          obs.xCm,
          obs.yCm,
          obs.widthCm,
          obs.lengthCm
        )
      ) {
        invalidIds.add(court.unitId);
        obstacleWarning ??= `${label} đang chạm vùng không đặt sân "${obs.label}". Hãy dời sân sang chỗ trống.`;
      }
    }
  }

  for (const lm of draft.landmarks ?? []) {
    if (!lm.label.trim()) {
      blockingProblem ??= 'Hãy nhập tên cho khu vực hoặc vùng đất khuyết.';
    }
    if (
      lm.xCm < 0 ||
      lm.yCm < 0 ||
      lm.xCm + lm.widthCm > draft.widthCm ||
      lm.yCm + lm.lengthCm > draft.lengthCm
    ) {
      blockingProblem ??= `Khu vực "${lm.label}" đang vượt quá ranh giới khu đất.`;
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
}

type EditorStep = 'LAND' | 'COURTS' | 'ARRANGE';

export function CourtFloorEditor({
  tenantId,
  groupId,
  groupName,
  listing,
  onClose,
  onSaved,
}: CourtFloorEditorProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [units, setUnits] = useState<CourtFloorUnit[]>([]);
  const [draft, setDraft] = useState<CourtFloorDraft | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [selectedLandmarkId, setSelectedLandmarkId] = useState<string | null>(null);
  const [step, setStep] = useState<EditorStep>('LAND');
  const [columns, setColumns] = useState(1);
  const [snapGridCm, setSnapGridCm] = useState<number>(50);
  const [request, setRequest] = useState(0);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const [autoPlacedCount, setAutoPlacedCount] = useState(0);

  // Step 2: Inline add physical units to this venue group
  const [addUnitsCount, setAddUnitsCount] = useState<number>(1);
  const [addUnitsPrefix, setAddUnitsPrefix] = useState<string>('SAN');
  const [addingUnits, setAddingUnits] = useState<boolean>(false);

  const sportSubtypes = useMemo(
    () => getCourtSubtypesForSport(listing?.sportCode),
    [listing?.sportCode]
  );
  const landPresets = useMemo(
    () => getLandPlotPresets(listing?.sportCode),
    [listing?.sportCode]
  );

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
    void marketplaceApi
      .getCourtFloor(tenantId, groupId, controller.signal)
      .then(({ layout, units }) => {
        if (controller.signal.aborted) return;
        const active = new Set(units.map((unit) => unit.id));
        const defaultSpec = findCourtSubtypeSpec(listing?.sportCode);
        setUnits(units);
        setSelectedId(units[0]?.id ?? null);
        setColumns(suggestedColumns(units.length));

        if (!layout) {
          const initial = suggestedFloor(units);
          const packed = smartPackPlacements(
            units,
            initial.placements.map((p) => ({
              ...p,
              widthCm: defaultSpec.widthCm,
              lengthCm: defaultSpec.lengthCm,
              courtType: defaultSpec.code,
              surfaceSpec: defaultSpec.recommendedSurface,
              tier: defaultSpec.defaultTier ?? 'STANDARD',
            })),
            Math.max(initial.widthCm, 2800),
            Math.max(initial.lengthCm, 2400),
            [],
            listing?.sportCode
          );
          const minNeededW = packed.reduce((m, c) => Math.max(m, c.xCm + c.widthCm + 160), 2800);
          const minNeededL = packed.reduce((m, c) => Math.max(m, c.yCm + c.lengthCm + 160), 2400);
          setDraft({
            widthCm: Math.min(50_000, minNeededW),
            lengthCm: Math.min(50_000, minNeededL),
            version: 0,
            placements: packed,
            archetype: 'PARALLEL_FACING',
            venueModel: {
              environmentType: 'COVERED_DOME',
              surfaceType: defaultSpec.recommendedSurface,
              lightingType: 'LED chống chói tiêu chuẩn',
              ceilingHeightM: '9.5',
              amenities: ['Mái che toàn khu', 'Đèn LED chống chói'],
              overviewNote: '',
            },
            landmarks: [
              {
                id: 'lm-entrance',
                type: 'RECEPTION',
                label: 'Lối vào · Quầy Lễ Tân',
                xCm: 60,
                yCm: 20,
                widthCm: 520,
                lengthCm: 140,
              },
            ],
          });
          return;
        }

        const retained = layout.placements.filter((court) => active.has(court.unitId));
        const placedIds = new Set(retained.map((court) => court.unitId));
        const missing = units.filter((unit) => !placedIds.has(unit.id));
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
          units,
          retained,
          layout.widthCm,
          layout.lengthCm,
          baseLandmarks,
          listing?.sportCode
        );
        const neededWidth = packedAll.reduce(
          (m, item) => Math.max(m, item.xCm + item.widthCm + 120),
          layout.widthCm
        );
        const neededLength = packedAll.reduce(
          (m, item) => Math.max(m, item.yCm + item.lengthCm + 120),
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
      })
      .catch((cause) => {
        if (!controller.signal.aborted) {
          setError(describeSystemError(cause, 'Chưa tải được sơ đồ mặt bằng.').message);
        }
      });
    return () => controller.abort();
  }, [tenantId, groupId, request, listing?.sportCode]);

  const selected = draft?.placements.find((item) => item.unitId === selectedId);
  const selectedUnit = units.find((unit) => unit.id === selectedId);
  const selectedLandmark = (draft?.landmarks ?? []).find((lm) => lm.id === selectedLandmarkId);

  const analysis = useMemo(
    () => (draft ? analyzeLayout(draft, units.length) : { invalidIds: new Set<string>(), blockingProblem: null, obstacleWarning: null }),
    [draft, units.length]
  );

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
    const packed = smartPackPlacements(
      units,
      updated,
      draft.widthCm,
      draft.lengthCm,
      draft.landmarks ?? [],
      listing?.sportCode
    );
    setDraft({
      ...draft,
      placements: packed,
      widthCm: Math.min(50_000, packed.reduce((m, c) => Math.max(m, c.xCm + c.widthCm + 120), draft.widthCm)),
      lengthCm: Math.min(50_000, packed.reduce((m, c) => Math.max(m, c.yCm + c.lengthCm + 120), draft.lengthCm)),
    });
    setStatusNotice(`Đã áp dụng chuẩn "${spec.name}" cho cả ${units.length} sân và tự căn lại mặt bằng.`);
  };

  const rotateSelectedCourt = (unitId: string) => {
    const target = draft?.placements.find((p) => p.unitId === unitId);
    if (!target || !draft) return;
    const nextW = target.lengthCm;
    const nextL = target.widthCm;
    editPlacement(unitId, {
      widthCm: Math.min(nextW, draft.widthCm),
      lengthCm: Math.min(nextL, draft.lengthCm),
      xCm: Math.max(0, Math.min(draft.widthCm - Math.min(nextW, draft.widthCm), target.xCm)),
      yCm: Math.max(0, Math.min(draft.lengthCm - Math.min(nextL, draft.lengthCm), target.yCm)),
    });
  };

  const nudgeSelectedCourt = (dxCm: number, dyCm: number) => {
    if (!selected || !draft) return;
    editPlacement(selected.unitId, {
      xCm: Math.max(0, Math.min(draft.widthCm - selected.widthCm, selected.xCm + dxCm)),
      yCm: Math.max(0, Math.min(draft.lengthCm - selected.lengthCm, selected.yCm + dyCm)),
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

  const addLandmark = (preset: { type: FloorLandmarkType; label: string; w: number; l: number }) => {
    if (!draft || saving) return;
    const widthCm = Math.min(preset.w, draft.widthCm);
    const lengthCm = Math.min(preset.l, draft.lengthCm);
    const created: FloorLandmark = {
      id: `lm-${Date.now().toString(36)}`,
      type: preset.type,
      label: preset.label,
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

  const handleAddUnitsInline = async () => {
    if (!draft || addingUnits) return;
    const count = Math.max(1, Math.min(20, Math.floor(addUnitsCount)));
    setAddingUnits(true);
    setError(null);
    setStatusNotice(null);
    try {
      const created = await marketplaceApi.addGroupUnits(groupId, {
        count,
        prefix: addUnitsPrefix.trim() || 'SAN',
      });
      const existingIds = new Set(units.map((u) => u.id));
      const newFloorUnits: CourtFloorUnit[] = created
        .filter((u) => !existingIds.has(u.id))
        .map((u) => ({ id: u.id, unitNumber: u.unitNumber }));

      if (newFloorUnits.length > 0) {
        const nextUnits = [...units, ...newFloorUnits];
        const packed = smartPackPlacements(
          nextUnits,
          draft.placements,
          draft.widthCm,
          draft.lengthCm,
          draft.landmarks ?? [],
          listing?.sportCode
        );
        const neededW = packed.reduce((m, c) => Math.max(m, c.xCm + c.widthCm + 120), draft.widthCm);
        const neededL = packed.reduce((m, c) => Math.max(m, c.yCm + c.lengthCm + 120), draft.lengthCm);
        setUnits(nextUnits);
        setSelectedId(newFloorUnits[0].id);
        setDraft({
          ...draft,
          widthCm: Math.min(50_000, neededW),
          lengthCm: Math.min(50_000, neededL),
          placements: packed,
        });
        setStatusNotice(
          `Đã thêm ${newFloorUnits.length} sân mới (${newFloorUnits.map((u) => u.unitNumber).join(', ')}) vào sân tổng và tự động bố trí lên bản đồ.`
        );
      }
    } catch (cause) {
      setError(describeSystemError(cause, 'Không thêm được sân mới vào cụm.').message);
    } finally {
      setAddingUnits(false);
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
      listing?.sportCode
    );
    const neededW = packed.reduce((m, c) => Math.max(m, c.xCm + c.widthCm + 120), draft.widthCm);
    const neededL = packed.reduce((m, c) => Math.max(m, c.yCm + c.lengthCm + 120), draft.lengthCm);
    setDraft({
      ...draft,
      widthCm: Math.min(50_000, neededW),
      lengthCm: Math.min(50_000, neededL),
      placements: packed,
    });
    setStatusNotice('Đã xếp lại tất cả sân nhỏ theo đúng kích thước chuẩn và tránh vùng cột / đất khuyết.');
  };

  const addMissingPlacement = () => {
    if (!draft || !selectedUnit || selected) return;
    const defaultSpec = findCourtSubtypeSpec(listing?.sportCode);
    const court: CourtFloorPlacement = {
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
    setDraft({ ...draft, placements: [...draft.placements, court] });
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
      setError(describeSystemError(cause, 'Chưa lưu được sơ đồ mặt bằng.').message);
      setSaving(false);
    }
  };

  return (
    <dialog
      ref={dialog}
      aria-labelledby="court-floor-editor-title"
      onCancel={(event) => {
        event.preventDefault();
        if (!saving) onClose();
      }}
      className="fixed inset-0 m-auto max-h-[calc(100dvh-1rem)] w-[calc(100%-1rem)] max-w-[1280px] overflow-auto rounded-[24px] border border-[#D7E4DB] bg-white text-[#163D2D] shadow-2xl backdrop:bg-[#0C211B]/65 sm:max-h-[calc(100dvh-2.5rem)]"
    >
      <header className="sticky top-0 z-30 flex items-start justify-between gap-3 border-b border-[#E0E9E2] bg-white px-4 py-3.5 sm:px-6">
        <div className="flex min-w-0 items-center gap-3">
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-[#E3F0E7]">
            <PencilRuler aria-hidden="true" size={19} />
          </span>
          <div>
            <h2 id="court-floor-editor-title" className="text-base font-bold tracking-tight sm:text-lg">
              Thiết kế Đất Đai, Số Sân &amp; Vị Trí Cụm Sân
            </h2>
            <p className="text-xs text-[#537064]">
              {groupName} {listing?.sportName ? `· ${listing.sportName}` : ''} — Bước 1: Khu đất tổng → Bước 2: Số sân &amp; phân loại → Bước 3: Sắp xếp từng chỗ
            </p>
          </div>
        </div>
        <button
          type="button"
          aria-label="Đóng thiết lập"
          onClick={onClose}
          disabled={saving}
          className={`${actionStyle} px-2.5`}
        >
          <X size={18} aria-hidden="true" />
        </button>
      </header>

      <div className="space-y-4 p-4 sm:p-6">
        {error && <InlineAlertBanner kind="error" message={error} onDismiss={() => setError(null)} />}
        {statusNotice && !error && (
          <InlineAlertBanner kind="success" message={statusNotice} onDismiss={() => setStatusNotice(null)} />
        )}
        {autoPlacedCount > 0 && !error && (
          <InlineAlertBanner
            kind="info"
            message={`Hệ thống đã tự động xếp bổ sung ${autoPlacedCount} sân vật lý mới vào vùng trống trên khu đất. Hãy kiểm tra vị trí ở Bước 3 và bấm Lưu.`}
          />
        )}
        {!draft && !error && (
          <p role="status" className="py-5 text-sm">
            Đang tải khu đất, danh sách sân và bản đồ mặt bằng…
          </p>
        )}

        {draft && (
          <fieldset
            disabled={saving}
            className="grid min-w-0 items-start gap-4 lg:grid-cols-[minmax(0,1fr)_410px]"
          >
            {/* LEFT: INTERACTIVE LAND & COURT CANVAS (ALWAYS LIVE) */}
            <div className="min-w-0 space-y-2.5">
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
                  onMove={(id, xCm, yCm) => editPlacement(id, { xCm, yCm })}
                  onMoveLandmark={(id, xCm, yCm) => editLandmark(id, { xCm, yCm })}
                />
              ) : (
                <p className="rounded-xl border border-[#DAE5DD] bg-[#F4F8F5] p-5 text-sm">
                  Nhập kích thước khu đất hợp lệ (1–500 m) để hiển thị mặt bằng.
                </p>
              )}

              {/* Quick Interactive Canvas Bar */}
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[#E0E9E2] bg-[#F7FAF8] px-3.5 py-2 text-[11px] text-[#40564A]">
                <span className="tabular-nums">
                  Khu đất: <strong className="text-[#163D2D]">{asMetres(draft.widthCm)}×{asMetres(draft.lengthCm)}m</strong> ({landAreaSqm.toLocaleString('vi-VN')} m²) ·{' '}
                  Sân chiếm <strong className="text-[#163D2D]">{courtsAreaSqm.toLocaleString('vi-VN')} m²</strong> ({utilizationPct}%)
                </span>
                <label className="inline-flex cursor-pointer items-center gap-1.5 font-semibold text-[#16422C]">
                  <Magnet size={13} />
                  <input
                    type="checkbox"
                    checked={snapGridCm === 50}
                    onChange={(e) => setSnapGridCm(e.target.checked ? 50 : 10)}
                    className="accent-[#16422C]"
                  />
                  Hít lưới 0,5 m khi kéo
                </label>
              </div>
            </div>

            {/* RIGHT: 3-STEP STRUCTURED INSPECTOR */}
            <div className="space-y-3">
              {/* 3-Step Tab Header */}
              <nav
                aria-label="Quy trình thiết lập mặt bằng"
                className="grid grid-cols-3 gap-1 rounded-2xl border border-[#DAE5DD] bg-[#F5F9F6] p-1 text-[11px] font-bold"
              >
                {([
                  { id: 'LAND', num: '1', label: 'Đất đai & Sân tổng', Icon: Layers },
                  { id: 'COURTS', num: '2', label: `Số sân (${units.length})`, Icon: Grid2X2 },
                  { id: 'ARRANGE', num: '3', label: 'Xếp vị trí', Icon: Compass },
                ] as const).map(({ id, num, label, Icon }) => {
                  const active = step === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setStep(id)}
                      className={`inline-flex cursor-pointer items-center justify-center gap-1 rounded-xl px-2 py-2.5 transition ${
                        active ? 'bg-[#16422C] text-white shadow-2xs' : 'text-[#40564A] hover:bg-white'
                      }`}
                    >
                      <span
                        className={`grid h-4 w-4 shrink-0 place-items-center rounded-full text-[10px] ${
                          active ? 'bg-[#E7F7D4] text-[#0F172A]' : 'bg-[#DCE8E0] text-[#16422C]'
                        }`}
                      >
                        {num}
                      </span>
                      <Icon size={12} className="hidden sm:inline shrink-0" />
                      <span className="truncate">{label}</span>
                    </button>
                  );
                })}
              </nav>

              {/* ================= STEP 1: LAND & TOTAL INFRASTRUCTURE ================= */}
              {step === 'LAND' && (
                <div className="space-y-3">
                  <section aria-label="Cài đặt kích thước khu đất" className="space-y-3 rounded-2xl border border-[#DAE5DD] p-4">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="text-sm font-bold">1. Kích thước lô đất &amp; hạ tầng tổng</h3>
                      <span className="rounded-full bg-[#EEF7F0] px-2.5 py-0.5 text-[11px] font-bold text-[#16422C] tabular-nums">
                        {landAreaSqm.toLocaleString('vi-VN')} m²
                      </span>
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <MeterField
                        label="Chiều rộng khu đất"
                        cm={draft.widthCm}
                        min={1}
                        onChange={(widthCm) => setDraft({ ...draft, widthCm })}
                      />
                      <MeterField
                        label="Chiều dài khu đất"
                        cm={draft.lengthCm}
                        min={1}
                        onChange={(lengthCm) => setDraft({ ...draft, lengthCm })}
                      />
                    </div>

                    <div className="space-y-1.5">
                      <span className="block text-[11px] font-semibold text-[#537064]">Mẫu kích thước đất nhanh</span>
                      <div className="flex flex-wrap gap-1.5">
                        {landPresets.map((preset) => (
                          <button
                            key={preset.id}
                            type="button"
                            onClick={() =>
                              setDraft({ ...draft, widthCm: preset.widthCm, lengthCm: preset.lengthCm })
                            }
                            className="cursor-pointer rounded-full border border-[#D4E4DA] bg-[#F6FAF7] px-2.5 py-1 text-[11px] font-semibold text-[#16422C] hover:bg-[#E7F3EC]"
                          >
                            {preset.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    {utilizationPct > 92 && (
                      <p className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] font-medium text-amber-950">
                        Diện tích các sân đang chiếm tới {utilizationPct}% khu đất — nên mở rộng thêm vài mét để làm lối đi giữa các sân.
                      </p>
                    )}

                    <div className="space-y-2 border-t border-[#E6EEE8] pt-3">
                      <span className="block text-xs font-semibold text-[#40564A]">Loại không gian / Kết cấu khu đất</span>
                      <div className="flex flex-wrap gap-1.5">
                        {ENVIRONMENT_OPTIONS.map((opt) => {
                          const active = (draft.venueModel?.environmentType ?? 'COVERED_DOME') === opt.id;
                          return (
                            <button
                              key={opt.id}
                              type="button"
                              onClick={() => updateVenueModel({ environmentType: opt.id })}
                              className={`cursor-pointer rounded-full border px-2.5 py-1 text-[11px] font-semibold ${
                                active
                                  ? 'border-[#16422C] bg-[#16422C] text-white'
                                  : 'border-[#D4E4DA] bg-[#F6FAF7] text-[#40564A]'
                              }`}
                            >
                              {opt.label}
                            </button>
                          );
                        })}
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <label className="block space-y-1">
                          <span className="block text-[11px] font-semibold text-[#40564A]">Hệ thống đèn</span>
                          <input
                            value={draft.venueModel?.lightingType ?? ''}
                            maxLength={120}
                            placeholder="LED 400W chống chói"
                            className={fieldStyle}
                            onChange={(e) => updateVenueModel({ lightingType: e.target.value })}
                          />
                        </label>
                        <label className="block space-y-1">
                          <span className="block text-[11px] font-semibold text-[#40564A]">Chiều cao trần (m)</span>
                          <input
                            value={draft.venueModel?.ceilingHeightM ?? ''}
                            maxLength={32}
                            placeholder="10.5"
                            className={fieldStyle}
                            onChange={(e) => updateVenueModel({ ceilingHeightM: e.target.value })}
                          />
                        </label>
                      </div>
                      <label className="block space-y-1">
                        <span className="block text-[11px] font-semibold text-[#40564A]">Tiện ích tổng thể của cơ sở</span>
                        <div className="flex flex-wrap gap-1">
                          {VENUE_AMENITY_PRESETS.map((am) => {
                            const active = (draft.venueModel?.amenities ?? []).includes(am);
                            return (
                              <button
                                key={am}
                                type="button"
                                onClick={() => toggleVenueAmenity(am)}
                                className={`cursor-pointer rounded-full border px-2 py-0.5 text-[10.5px] font-semibold ${
                                  active
                                    ? 'border-[#16422C] bg-[#16422C] text-white'
                                    : 'border-[#D4E4DA] bg-[#F6FAF7] text-[#40564A]'
                                }`}
                              >
                                {am}
                              </button>
                            );
                          })}
                        </div>
                      </label>
                    </div>
                  </section>

                  {/* Obstacles & Land Cutouts + Landmarks */}
                  <section aria-label="Vùng đất khuyết và khu vực tiện ích" className="space-y-2.5 rounded-2xl border border-[#DAE5DD] p-4">
                    <h3 className="text-sm font-bold flex items-center gap-1.5">
                      <MapPin size={14} className="text-[#16422C]" />
                      Vùng khuyết đất, cột trụ &amp; khu vực ({draft.landmarks?.length ?? 0})
                    </h3>
                    <p className="text-[11.5px] text-[#537064]">
                      Gắn góc đất không đặt được sân (cột kèo, đất vát), lối vào, quầy lễ tân… rồi kéo đúng vị trí trên bản đồ bên trái.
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
                          {preset.label}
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
                              {lm.label} ({lm.type === 'OBSTACLE' ? 'Không đặt sân' : lm.type})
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
                                aria-label="Xóa khu vực"
                                onClick={() => removeLandmark(selectedLandmark.id)}
                                className="grid h-10 w-10 shrink-0 place-items-center rounded-xl border border-red-200 text-red-600 hover:bg-red-50"
                              >
                                <Trash2 size={14} />
                              </button>
                            </div>
                            <div className="grid grid-cols-2 gap-2">
                              <MeterField
                                label="Cách mép trái"
                                cm={selectedLandmark.xCm}
                                onChange={(xCm) => editLandmark(selectedLandmark.id, { xCm })}
                              />
                              <MeterField
                                label="Cách mép trên"
                                cm={selectedLandmark.yCm}
                                onChange={(yCm) => editLandmark(selectedLandmark.id, { yCm })}
                              />
                              <MeterField
                                label="Rộng"
                                cm={selectedLandmark.widthCm}
                                min={0.25}
                                onChange={(widthCm) => editLandmark(selectedLandmark.id, { widthCm })}
                              />
                              <MeterField
                                label="Dài"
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
                    <span>Tiếp theo: Bước 2 — Số sân &amp; Phân loại sân nhỏ</span>
                    <ArrowRight size={14} />
                  </button>
                </div>
              )}

              {/* ================= STEP 2: COURT COUNT & INDIVIDUAL COURT TYPES ================= */}
              {step === 'COURTS' && (
                <div className="space-y-3">
                  {/* Total Courts Counter & Quick Add inside Venue */}
                  <section aria-label="Số sân trong sân tổng" className="space-y-2.5 rounded-2xl border border-[#DAE5DD] p-4">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="text-sm font-bold">
                        2. Số sân trong sân tổng
                      </h3>
                      <span className="rounded-full bg-[#16422C] px-2.5 py-0.5 text-[11px] font-bold text-[#E7F7D4] tabular-nums">
                        {units.length} sân con
                      </span>
                    </div>

                    <div className="flex flex-wrap items-end gap-2 rounded-xl border border-[#E6EEE8] bg-[#F8FBF9] p-2.5">
                      <label className="w-20 space-y-1">
                        <span className="block text-[10.5px] font-semibold text-[#40564A]">Thêm (sân)</span>
                        <input
                          type="number"
                          min={1}
                          max={20}
                          value={addUnitsCount}
                          onChange={(e) => setAddUnitsCount(Number(e.target.value) || 1)}
                          className="h-9 w-full rounded-lg border border-[#DAE5DD] bg-white px-2 text-sm font-bold tabular-nums text-[#163D2D]"
                        />
                      </label>
                      <label className="min-w-0 flex-1 space-y-1">
                        <span className="block text-[10.5px] font-semibold text-[#40564A]">Tiền tố mã</span>
                        <input
                          value={addUnitsPrefix}
                          maxLength={12}
                          onChange={(e) => setAddUnitsPrefix(e.target.value)}
                          placeholder="SAN"
                          className="h-9 w-full rounded-lg border border-[#DAE5DD] bg-white px-2.5 text-xs font-semibold text-[#163D2D]"
                        />
                      </label>
                      <button
                        type="button"
                        disabled={addingUnits}
                        onClick={() => void handleAddUnitsInline()}
                        className="inline-flex h-9 cursor-pointer items-center gap-1 rounded-lg bg-[#16422C] px-3 text-xs font-bold text-white hover:bg-[#0F172A] disabled:opacity-50"
                      >
                        <Plus size={13} />
                        {addingUnits ? 'Đang thêm…' : 'Thêm vào sân tổng'}
                      </button>
                    </div>

                    {/* Quick Small-Court Selector Pills */}
                    <div className="space-y-1">
                      <span className="block text-[11px] font-semibold text-[#40564A]">
                        Chọn nhanh sân nhỏ để phân loại &amp; cấu hình riêng:
                      </span>
                      <div className="grid grid-cols-2 gap-1.5 max-h-36 overflow-y-auto pr-0.5">
                        {units.map((u) => {
                          const p = draft.placements.find((item) => item.unitId === u.id);
                          const isSel = selectedId === u.id;
                          const subtype = p?.courtType
                            ? findCourtSubtypeSpec(listing?.sportCode, p.courtType)
                            : null;
                          const hasInvalid = analysis.invalidIds.has(u.id);
                          return (
                            <button
                              key={u.id}
                              type="button"
                              onClick={() => setSelectedId(u.id)}
                              className={`flex cursor-pointer items-center justify-between gap-1 rounded-xl border px-2.5 py-1.5 text-left transition ${
                                isSel
                                  ? 'border-[#16422C] bg-[#EEF7F0] ring-1 ring-[#16422C]/30'
                                  : hasInvalid
                                    ? 'border-rose-300 bg-rose-50'
                                    : 'border-[#E2ECE6] bg-white hover:bg-[#F7FAF8]'
                              }`}
                            >
                              <div className="min-w-0">
                                <div className="truncate text-xs font-bold text-[#163D2D]">
                                  {p?.label ?? courtDisplayName(u.unitNumber)}
                                </div>
                                <div className="truncate text-[10px] text-[#537064]">
                                  {subtype ? subtype.shortTag : 'Chuẩn'} · {p ? `${asMetres(p.widthCm)}×${asMetres(p.lengthCm)}m` : 'Chưa đặt'}
                                </div>
                              </div>
                              {p?.tier === 'VIP' && (
                                <span className="shrink-0 rounded-full bg-amber-100 px-1.5 py-0.5 text-[9px] font-bold text-amber-900">
                                  VIP
                                </span>
                              )}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </section>

                  {/* Differentiate Each Selected Small Court */}
                  {selected ? (
                    <section aria-label="Phân loại sân nhỏ" className="space-y-3 rounded-2xl border border-[#DAE5DD] p-4">
                      <div className="flex items-center justify-between gap-2">
                        <h3 className="text-sm font-bold">
                          Loại &amp; thông số: <span className="text-[#16422C]">{selected.label}</span>
                        </h3>
                        <span className="text-[11px] font-semibold text-[#537064] tabular-nums">
                          {asMetres(selected.widthCm)} × {asMetres(selected.lengthCm)} m
                        </span>
                      </div>

                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-[#40564A]">Phân loại loại sân chuẩn</span>
                          <button
                            type="button"
                            onClick={() =>
                              applySubtypeToAllCourts(selected.courtType ?? sportSubtypes[0].code)
                            }
                            className="cursor-pointer text-[10.5px] font-bold text-[#0E4F7E] hover:underline"
                          >
                            Áp loại này cho cả {units.length} sân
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
                                    ? 'border-[#16422C] bg-[#EEF7F0] ring-1 ring-[#16422C]/25'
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

                      <div className="space-y-1.5">
                        <span className="block text-xs font-semibold text-[#40564A]">Phân hạng vị trí sân</span>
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
                                className={`cursor-pointer rounded-full border px-2.5 py-1 text-[11px] font-semibold ${
                                  active
                                    ? 'border-[#16422C] bg-[#16422C] text-white'
                                    : 'border-[#D4E4DA] bg-[#F6FAF7] text-[#40564A]'
                                }`}
                              >
                                {opt.label}
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-2">
                        <label className="block space-y-1">
                          <span className="block text-[11px] font-semibold text-[#40564A]">Tên hiển thị sân</span>
                          <input
                            value={selected.label}
                            maxLength={48}
                            className={fieldStyle}
                            onChange={(e) => editPlacement(selected.unitId, { label: e.target.value })}
                          />
                        </label>
                        <label className="block space-y-1">
                          <span className="block text-[11px] font-semibold text-[#40564A]">Khu vực / Dãy</span>
                          <input
                            value={selected.zoneName ?? ''}
                            maxLength={64}
                            placeholder="VD: Khu VIP Mặt tiền"
                            className={fieldStyle}
                            onChange={(e) => editPlacement(selected.unitId, { zoneName: e.target.value })}
                          />
                        </label>
                      </div>

                      <label className="block space-y-1">
                        <span className="block text-[11px] font-semibold text-[#40564A]">Mặt sân riêng</span>
                        <input
                          value={selected.surfaceSpec ?? ''}
                          maxLength={96}
                          placeholder="VD: Acrylic 7 lớp / Thảm BWF 5mm"
                          className={fieldStyle}
                          onChange={(e) => editPlacement(selected.unitId, { surfaceSpec: e.target.value })}
                        />
                      </label>

                      <div className="space-y-1">
                        <span className="block text-[11px] font-semibold text-[#40564A]">Đặc điểm vị trí riêng của sân này</span>
                        <div className="flex flex-wrap gap-1">
                          {COURT_FEATURE_PRESETS.map((feat) => {
                            const active = (selected.features ?? []).includes(feat);
                            return (
                              <button
                                key={feat}
                                type="button"
                                onClick={() => toggleCourtFeature(selected.unitId, feat)}
                                className={`cursor-pointer rounded-full border px-2 py-0.5 text-[10.5px] font-semibold ${
                                  active
                                    ? 'border-[#16422C] bg-[#16422C] text-white'
                                    : 'border-[#D4E4DA] bg-[#F6FAF7] text-[#40564A]'
                                }`}
                              >
                                {feat}
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      <label className="block space-y-1">
                        <span className="block text-[11px] font-semibold text-[#40564A]">Ghi chú cho khách chọn chỗ</span>
                        <input
                          value={selected.positionNote ?? ''}
                          maxLength={200}
                          placeholder="VD: Gần quầy nước, ít chói nắng chiều, biên rộng..."
                          className={fieldStyle}
                          onChange={(e) => editPlacement(selected.unitId, { positionNote: e.target.value })}
                        />
                      </label>
                    </section>
                  ) : (
                    <button type="button" onClick={addMissingPlacement} className={actionStyle}>
                      <Plus size={14} /> Đặt {selectedUnit?.unitNumber ?? 'sân'} lên bản đồ
                    </button>
                  )}

                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => setStep('LAND')}
                      className={`${actionStyle} flex-1`}
                    >
                      ← Quay lại Đất đai
                    </button>
                    <button
                      type="button"
                      onClick={() => setStep('ARRANGE')}
                      className="flex flex-[2] cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-[#0F172A] py-2.5 text-xs font-bold text-white transition hover:bg-[#16422C]"
                    >
                      <span>Tiếp theo: Xếp vị trí →</span>
                    </button>
                  </div>
                </div>
              )}

              {/* ================= STEP 3: ARRANGE SMALL COURTS ON LAND ================= */}
              {step === 'ARRANGE' && (
                <div className="space-y-3">
                  <section aria-label="Sắp xếp tự động và kiến trúc" className="space-y-3 rounded-2xl border border-[#DAE5DD] p-4">
                    <h3 className="text-sm font-bold">3. Sắp xếp vị trí trên khu đất</h3>
                    <p className="text-[11.5px] text-[#537064]">
                      Kéo-thả từng sân trực tiếp trên mặt bằng bên trái hoặc chọn mẫu bố cục bên dưới. Các vị trí góc / hẹp có thể xoay ngang 90°.
                    </p>

                    <button
                      type="button"
                      onClick={smartArrangeAvoidingObstacles}
                      disabled={!validSurface}
                      className="flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-[#16422C]/30 bg-[#EEF7F0] py-2 text-xs font-bold text-[#16422C] transition hover:bg-[#DFEFE4]"
                    >
                      <Sparkles size={14} />
                      Tự xếp thông minh (theo cỡ từng sân &amp; né cột/vùng khuyết)
                    </button>

                    <div className="flex items-end gap-2">
                      <label className="min-w-0 flex-1 space-y-1">
                        <span className="block text-[11px] font-semibold text-[#40564A]">Chia đều theo cột</span>
                        <select
                          value={columns}
                          onChange={(event) => setColumns(Number(event.target.value))}
                          className={fieldStyle}
                        >
                          {Array.from({ length: Math.max(1, units.length) }, (_, i) => (
                            <option key={i + 1} value={i + 1}>
                              {i + 1} cột
                            </option>
                          ))}
                        </select>
                      </label>
                      <button type="button" onClick={arrangeGrid} disabled={!validSurface} className={actionStyle}>
                        <Grid2X2 aria-hidden="true" size={14} /> Chia lưới đều
                      </button>
                    </div>

                    <div className="space-y-1.5 border-t border-[#E6EEE8] pt-2.5">
                      <span className="block text-[11px] font-semibold text-[#40564A]">Kiến trúc sân mẫu</span>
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
                              {arch.label}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </section>

                  {/* Fine-tuning Position & Rotation for Selected Court */}
                  <section aria-label="Tinh chỉnh tọa độ sân đang chọn" className="space-y-3 rounded-2xl border border-[#DAE5DD] p-4">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="text-sm font-bold">Vị trí sân đang chọn</h3>
                      <select
                        value={selectedId ?? ''}
                        onChange={(e) => setSelectedId(e.target.value)}
                        className="h-8 rounded-lg border border-[#DAE5DD] bg-white px-2 text-xs font-bold text-[#163D2D]"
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
                              {asMetres(selected.widthCm)} × {asMetres(selected.lengthCm)} m · Hướng{' '}
                              <strong>{selected.widthCm > selected.lengthCm ? 'Ngang (90°)' : 'Dọc (0°)'}</strong>
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => rotateSelectedCourt(selected.unitId)}
                            className={actionStyle}
                          >
                            <RotateCw size={13} /> Xoay 90°
                          </button>
                        </div>

                        {/* Precision 0.5m D-pad Nudge */}
                        <div className="flex items-center justify-between gap-2 text-[11px] font-semibold text-[#40564A]">
                          <span>Dịch chuyển 0,5 m:</span>
                          <div className="flex items-center gap-1">
                            <button type="button" aria-label="Dịch trái" onClick={() => nudgeSelectedCourt(-50, 0)} className={`${actionStyle} min-h-8 px-2`}>
                              <ArrowLeft size={13} />
                            </button>
                            <button type="button" aria-label="Dịch lên" onClick={() => nudgeSelectedCourt(0, -50)} className={`${actionStyle} min-h-8 px-2`}>
                              <ArrowUp size={13} />
                            </button>
                            <button type="button" aria-label="Dịch xuống" onClick={() => nudgeSelectedCourt(0, 50)} className={`${actionStyle} min-h-8 px-2`}>
                              <ArrowDown size={13} />
                            </button>
                            <button type="button" aria-label="Dịch phải" onClick={() => nudgeSelectedCourt(50, 0)} className={`${actionStyle} min-h-8 px-2`}>
                              <ArrowRight size={13} />
                            </button>
                          </div>
                        </div>

                        <div className="grid grid-cols-2 gap-2">
                          <MeterField
                            label="Cách mép trái"
                            cm={selected.xCm}
                            onChange={(xCm) => editPlacement(selected.unitId, { xCm })}
                          />
                          <MeterField
                            label="Cách mép trên"
                            cm={selected.yCm}
                            onChange={(yCm) => editPlacement(selected.unitId, { yCm })}
                          />
                          <MeterField
                            label="Rộng sân"
                            cm={selected.widthCm}
                            min={0.25}
                            onChange={(widthCm) => editPlacement(selected.unitId, { widthCm })}
                          />
                          <MeterField
                            label="Dài sân"
                            cm={selected.lengthCm}
                            min={0.25}
                            onChange={(lengthCm) => editPlacement(selected.unitId, { lengthCm })}
                          />
                        </div>
                      </>
                    ) : (
                      <button type="button" onClick={addMissingPlacement} className={actionStyle}>
                        Đặt sân lên mặt bằng
                      </button>
                    )}

                    <label className="block space-y-1 border-t border-[#E6EEE8] pt-2.5">
                      <span className="block text-[11px] font-semibold text-[#40564A]">Mô tả tổng quan model sân (cho khách xem)</span>
                      <textarea
                        rows={2}
                        maxLength={400}
                        value={draft.venueModel?.overviewNote ?? ''}
                        placeholder="VD: Khu sân gồm sân 01 trung tâm VIP mặt tiền và các sân phụ thoáng mát phía sau..."
                        className="w-full rounded-xl border border-[#DAE5DD] bg-white p-2.5 text-xs text-[#163D2D]"
                        onChange={(e) => updateVenueModel({ overviewNote: e.target.value })}
                      />
                    </label>
                  </section>

                  <button
                    type="button"
                    onClick={() => setStep('COURTS')}
                    className={`${actionStyle} w-full`}
                  >
                    ← Quay lại Bước 2 (Số sân &amp; Phân loại)
                  </button>
                </div>
              )}
            </div>
          </fieldset>
        )}
      </div>

      <footer className="sticky bottom-0 z-20 flex flex-wrap items-center justify-between gap-2 border-t border-[#E0E9E2] bg-white px-4 py-3 sm:px-6">
        <p className={`min-w-0 flex-1 text-xs font-medium ${issue ? 'text-rose-700 font-semibold' : 'text-[#537064]'}`}>
          {issue ? (
            issue
          ) : (
            <span className="inline-flex items-center gap-1.5 text-[#16422C]">
              <CheckCircle2 size={14} />
              Hợp lệ: {units.length} sân trên lô đất {draft ? `${asMetres(draft.widthCm)}×${asMetres(draft.lengthCm)}m` : ''}
              {draft?.version ? ` · Bản lưu #${draft.version}` : ''}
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
            <RotateCcw aria-hidden="true" size={14} /> Tải lại
          </button>
          <button
            type="button"
            onClick={save}
            disabled={saving || !draft || Boolean(analysis.blockingProblem) || !units.length}
            className="min-h-10 cursor-pointer rounded-xl bg-[#16422C] px-5 text-xs font-bold text-white hover:bg-[#23563C] disabled:cursor-not-allowed disabled:opacity-50"
          >
            {saving ? 'Đang lưu…' : 'Lưu cấu hình Đất & Sân'}
          </button>
        </div>
      </footer>
    </dialog>
  );
}
