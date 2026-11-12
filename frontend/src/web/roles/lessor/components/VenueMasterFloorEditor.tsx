import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronDown, DraftingCompass, MapPin, Plus, RotateCcw, Trash2, X } from 'lucide-react';
import { marketplaceApi } from '@shared/api/marketplaceApi';
import { ApiRequestError } from '@shared/utils/systemMessages';
import { findCourtSubtypeSpec, getCourtSubtypesForSport, type CourtSubtypeSpec } from '@shared/components/court-floor/sportCourtSpecs';
import { landmarkStyles, VenueFloorMap, venueSportColor } from '@shared/components/venue-floor/VenueFloorMap';
import { canPlaceRectangle, getVenueGeometryIssues } from '@shared/components/venue-floor/venueGeometry';
import type {
  VenueFloorEditorData, VenueFloorLandmark, VenueFloorLandmarkType, VenueFloorPlacement,
  VenueFloorPlan, VenueFloorRect, VenueFloorSave, VenueFloorUnit, VenueMasterFloor,
} from '@shared/types/marketplace';

const input = 'w-full rounded-lg border border-[#D7E5DE] bg-white px-2.5 py-1.5 text-sm font-medium text-[#173D31] focus:border-[#44816A] focus:outline-none focus:ring-2 focus:ring-[#DBEBE1]';
const secondary = 'inline-flex min-h-9 items-center justify-center gap-1.5 rounded-lg border border-[#D7E5DE] bg-white px-2.5 text-xs font-semibold text-[#235340] hover:bg-[#EDF6F0] disabled:opacity-45';
const primary = 'inline-flex min-h-9 items-center justify-center gap-1.5 rounded-lg bg-[#195740] px-3.5 text-xs font-semibold text-white hover:bg-[#124732] disabled:opacity-45';
const displayNumber = new Intl.NumberFormat('vi-VN');

function floorDraft(saved: VenueMasterFloor | null, venueName: string): VenueFloorPlan {
  return saved
    ? { title: saved.title, widthCm: saved.widthCm, lengthCm: saved.lengthCm, landmarks: saved.landmarks,
        placements: saved.courts.map(court => court.placement) }
    : { title: venueName.slice(0, 80), widthCm: 5000, lengthCm: 3600, placements: [], landmarks: [] };
}

function MeterField({ label, value, onChange, min = 0 }: {
  label: string;
  value: number;
  onChange: (value: number) => void;
  min?: number;
}) {
  return (
    <label className="space-y-1 text-[11px] font-semibold text-[#38594C]">
      <span className="block">{label} (m)</span>
      <input type="number" step="any" min={min} max={500} value={value / 100} className={input}
        onChange={event => onChange(Math.round(Number(event.target.value) * 100))} />
    </label>
  );
}

function firstOpenPosition(plan: VenueFloorPlan, size: Pick<VenueFloorRect, 'widthCm' | 'lengthCm'>) {
  const step = Math.max(50, Math.round(Math.max(plan.widthCm, plan.lengthCm) / 80));
  for (let y = 0; y + size.lengthCm <= plan.lengthCm; y += step) {
    for (let x = 0; x + size.widthCm <= plan.widthCm; x += step) {
      if (canPlaceRectangle(plan, { ...size, xCm: x, yCm: y })) return { xCm: x, yCm: y };
    }
  }
  return null;
}

function placementFor(unit: VenueFloorUnit, model: CourtSubtypeSpec, point: { xCm: number; yCm: number }): VenueFloorPlacement {
  return { ...point, unitId: unit.id, label: unit.unitNumber, widthCm: model.widthCm,
    lengthCm: model.lengthCm, rotationDeg: 0, modelCode: model.code };
}

function withoutCourt(plan: VenueFloorPlan, id: string): VenueFloorPlan {
  return { ...plan, placements: plan.placements.filter(court => court.unitId !== id) };
}

export function VenueMasterFloorEditor({ tenantId, venueName, onClose, onSaved }: {
  tenantId: string;
  venueName: string;
  onClose: () => void;
  onSaved: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const savedPlan = useRef<VenueFloorPlan | null>(null);
  const [source, setSource] = useState<VenueFloorEditorData | null>(null);
  const [plan, setPlan] = useState<VenueFloorPlan | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [landmarkType, setLandmarkType] = useState<VenueFloorLandmarkType>('ENTRANCE');
  const [createGroupId, setCreateGroupId] = useState('');
  const [createCount, setCreateCount] = useState('1');
  const [createPrefix, setCreatePrefix] = useState('');
  const [createModelCode, setCreateModelCode] = useState<string | null>(null);
  const [retireTarget, setRetireTarget] = useState<VenueFloorUnit | null>(null);
  const [inventoryAction, setInventoryAction] = useState<'ADD' | 'RETIRE' | null>(null);
  const [retry, setRetry] = useState(0);
  const [saveAction, setSaveAction] = useState<VenueFloorSave['action'] | null>(null);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [versionConflict, setVersionConflict] = useState(false);
  const [confirmWithdraw, setConfirmWithdraw] = useState(false);

  useEffect(() => {
    const current = dialog.current;
    if (!current) return;
    current.showModal();
    return () => current.close();
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    marketplaceApi.getVenueFloor(tenantId, controller.signal).then(response => {
      if (controller.signal.aborted) return;
      setSource(response);
      savedPlan.current = floorDraft(response.layout, venueName);
      setPlan(savedPlan.current);
    }).catch(() => {
      if (!controller.signal.aborted) setError('Chưa tải được sơ đồ và danh sách sân. Vui lòng thử lại.');
    });
    return () => controller.abort();
  }, [tenantId, venueName, retry]);

  const unitsById = useMemo(() => new Map(source?.units.map(unit => [unit.id, unit])), [source]);
  const unitsByGroup = useMemo(() => {
    const index = new Map<string, VenueFloorUnit[]>();
    for (const unit of source?.units ?? []) {
      const list = index.get(unit.groupId);
      if (list) list.push(unit);
      else index.set(unit.groupId, [unit]);
    }
    return index;
  }, [source]);
  const groups = source?.groups ?? [];
  const createGroup = groups.find(group => group.groupId === createGroupId) ?? groups[0];
  const createModels = createGroup ? getCourtSubtypesForSport(createGroup.sportCode) : [];
  const createModel = createModels.find(model => model.code === createModelCode) ?? createModels[0];
  const count = Number(createCount);
  const validCount = Number.isInteger(count) && count >= 1 && count <= 40;
  const busy = !!saveAction || !!inventoryAction;
  const issues = useMemo(() => plan ? getVenueGeometryIssues(plan) : new Map<string, string>(), [plan]);
  const placedIds = new Set(plan?.placements.map(court => court.unitId));
  const courts = plan?.placements.flatMap(placement => {
    const unit = unitsById.get(placement.unitId);
    return unit ? [{ placement, unit }] : [];
  }) ?? [];
  const selectedCourt = plan?.placements.find(court => court.unitId === selectedId);
  const selectedLandmark = plan?.landmarks.find(landmark => landmark.id === selectedId);
  const selectedItem = selectedCourt ?? selectedLandmark;
  const selectedUnit = selectedCourt ? unitsById.get(selectedCourt.unitId) : undefined;
  const selectedModel = selectedUnit ? findCourtSubtypeSpec(selectedUnit.sportCode, selectedCourt?.modelCode) : null;
  const publishedVersion = source?.layout?.publishedVersion ?? null;
  const savedVersion = source?.layout?.version ?? 0;
  const planValid = !!plan?.title.trim() && plan.widthCm >= 500 && plan.widthCm <= 50000
    && plan.lengthCm >= 500 && plan.lengthCm <= 50000 && issues.size === 0
    && plan.placements.every(item => item.label.trim() && item.widthCm >= 100 && item.lengthCm >= 100 && Math.abs(item.rotationDeg) <= 360)
    && plan.landmarks.every(item => item.label.trim() && item.widthCm >= 25 && item.lengthCm >= 25);
  const dirty = !!plan && plan !== savedPlan.current;
  const canPublish = planValid && courts.some(court => court.unit.publicVisible);

  function edit(updater: (previous: VenueFloorPlan) => VenueFloorPlan) {
    if (busy) return;
    setPlan(previous => previous ? updater(previous) : previous);
    setNotice('');
    if (!versionConflict) setError('');
  }

  function select(id: string) {
    setSelectedId(id);
  }

  function updateItem(id: string, field: keyof VenueFloorRect | 'label' | 'rotationDeg' | 'modelCode', value: string | number) {
    edit(previous => ({
      ...previous,
      placements: previous.placements.map(court => court.unitId === id ? { ...court, [field]: value } : court),
      landmarks: previous.landmarks.map(landmark => landmark.id === id ? { ...landmark, [field]: value } : landmark),
    }));
  }

  function moveItem(id: string, xCm: number, yCm: number) {
    edit(previous => ({
      ...previous,
      placements: previous.placements.map(court => court.unitId === id ? { ...court, xCm, yCm } : court),
      landmarks: previous.landmarks.map(landmark => landmark.id === id ? { ...landmark, xCm, yCm } : landmark),
    }));
  }

  function addCourt(unit: VenueFloorUnit) {
    if (!plan || busy) return;
    if (placedIds.has(unit.id)) return select(unit.id);
    if (plan.placements.length >= 160) return setError('Sơ đồ hỗ trợ tối đa 160 sân.');
    const model = findCourtSubtypeSpec(unit.sportCode);
    const open = firstOpenPosition(plan, model);
    const placement = placementFor(unit, model, open ?? { xCm: 0, yCm: 0 });
    edit(previous => ({ ...previous, placements: [...previous.placements, placement] }));
    select(unit.id);
    if (!open) setError('Chưa tìm được vị trí trống. Hãy chỉnh kích thước, góc hoặc mặt bằng trước khi lưu.');
  }

  function addLandmark() {
    if (!plan || busy) return;
    if (plan.landmarks.length >= 60) return setError('Sơ đồ hỗ trợ tối đa 60 mốc.');
    const size = landmarkType === 'CORRIDOR' ? { widthCm: 180, lengthCm: 600 } : { widthCm: 280, lengthCm: 200 };
    const open = firstOpenPosition(plan, size);
    const landmark: VenueFloorLandmark = { ...size, ...(open ?? { xCm: 0, yCm: 0 }), type: landmarkType,
      id: crypto.randomUUID(), label: landmarkStyles[landmarkType].label };
    edit(previous => ({ ...previous, landmarks: [...previous.landmarks, landmark] }));
    select(landmark.id);
  }

  async function createCourts() {
    if (!source || !plan || !createGroup || !createModel || !validCount || busy || versionConflict) return;
    setInventoryAction('ADD');
    setError('');
    setNotice('');
    try {
      const units = await marketplaceApi.addGroupUnits(createGroup.groupId, {
        count, prefix: createPrefix.trim() || undefined,
      }, true);
      const added: VenueFloorUnit[] = units.map(({ id, unitNumber }) => ({ ...createGroup, id, unitNumber }));
      setSource({ ...source, units: [...source.units, ...added] });
      let arranged = plan;
      let first: string | undefined;
      for (const unit of added) {
        if (arranged.placements.length >= 160) break;
        const position = firstOpenPosition(arranged, createModel);
        if (!position) break;
        arranged = { ...arranged, placements: [...arranged.placements, placementFor(unit, createModel, position)] };
        first ??= unit.id;
      }
      const placed = arranged.placements.length - plan.placements.length;
      setPlan(arranged);
      if (first) setSelectedId(first);
      setNotice(`Đã thêm ${added.length} sân vật lý. ${placed > 0 ? `${placed} sân đã được đặt vào bản đang chỉnh. ` : ''}${
        placed < added.length ? `${added.length - placed} sân chưa có vị trí, chọn sân trong danh sách để bố trí và gán mẫu.` : 'Lưu sơ đồ để giữ các vị trí mới.'}`);
      onSaved();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Chưa thêm được sân vật lý.');
    } finally {
      setInventoryAction(null);
    }
  }

  async function retireCourt() {
    if (!retireTarget || !source || !plan || busy || versionConflict) return;
    const { id, unitNumber } = retireTarget;
    setInventoryAction('RETIRE');
    setError('');
    setNotice('');
    try {
      const result =
        typeof marketplaceApi.deleteGroupUnit === 'function'
          ? await marketplaceApi.deleteGroupUnit(id, true)
          : await (async () => {
              const patched = await marketplaceApi.updateGroupUnit(id, {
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
                floorPlanVersion: null,
              };
            })();
      const layout = source.layout && {
        ...source.layout,
        version: source.layout.version + 1,
        publishedVersion: source.layout.publishedVersion === source.layout.version
          ? source.layout.version + 1 : source.layout.publishedVersion,
        courts: source.layout.courts.filter(court => court.unit.id !== id),
      };
      setSource({ ...source, layout, units: source.units.filter(unit => unit.id !== id) });
      const previousSavedPlan = savedPlan.current;
      savedPlan.current = floorDraft(layout, venueName);
      setPlan(previousSavedPlan === plan ? savedPlan.current : withoutCourt(plan, id));
      setRetireTarget(null);
      if (selectedId === id) setSelectedId(null);
      setNotice(
        result.reassignedOrderCount > 0
          ? `Đã xóa sân ${unitNumber}, tự chuyển ${result.reassignedOrderCount} lịch đặt sang sân trống (${result.reassignedToUnits.join(', ')}) và cập nhật sơ đồ.`
          : `Đã ngừng cho thuê sân ${unitNumber} và cập nhật sơ đồ.`
      );
      onSaved();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Chưa ngừng cho thuê được sân.');
    } finally {
      setInventoryAction(null);
    }
  }

  async function save(action: VenueFloorSave['action']) {
    if (!plan || !planValid || busy || (action === 'PUBLISH' && !canPublish)) return;
    setSaveAction(action);
    setError('');
    setNotice('');
    setConfirmWithdraw(false);
    try {
      const layout = await marketplaceApi.saveVenueFloor(tenantId, { version: savedVersion, action, plan });
      setSource(previous => previous ? { ...previous, layout } : previous);
      savedPlan.current = floorDraft(layout, venueName);
      setPlan(savedPlan.current);
      setNotice(action === 'PUBLISH' ? 'Đã công bố mặt bằng cho khách.' : action === 'UNPUBLISH'
        ? 'Đã ẩn sơ đồ tổng khỏi trang đặt sân.' : 'Đã lưu bản nội bộ cho Chủ sân và Staff.');
      onSaved();
    } catch (cause) {
      setVersionConflict(cause instanceof ApiRequestError && cause.status === 409);
      setError(cause instanceof Error ? cause.message : 'Chưa lưu được sơ đồ. Vui lòng thử lại.');
    } finally {
      setSaveAction(null);
    }
  }

  function dismiss() {
    if (!busy && (!dirty || window.confirm('Bỏ các thay đổi chưa lưu trên sơ đồ tổng?'))) onClose();
  }

  function reload() {
    if (dirty && !window.confirm('Tải bản mới và bỏ thay đổi chưa lưu?')) return;
    setPlan(null);
    setSelectedId(null);
    setError('');
    setVersionConflict(false);
    setRetry(value => value + 1);
  }

  return (
    <dialog ref={dialog} aria-labelledby="venue-master-title" aria-busy={busy}
      className="fixed inset-0 m-auto max-h-[95vh] w-[min(97vw,1440px)] max-w-none overflow-auto rounded-2xl bg-white text-[#15372C] shadow-2xl backdrop:bg-[#09291F]/65"
      onCancel={event => { event.preventDefault(); dismiss(); }}>
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-[#DDE9E2] px-4 py-4 sm:px-6">
        <div className="flex items-center gap-3">
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-[#E9F3ED] text-[#205E46]">
            <DraftingCompass aria-hidden="true" size={20} />
          </span>
          <div>
            <h2 id="venue-master-title" className="text-lg font-bold tracking-tight sm:text-xl">Thiết lập sơ đồ tổng</h2>
            <p className="text-xs text-[#546D62]">{venueName}</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {source && <span className="rounded-full bg-[#ECF5EF] px-2.5 py-1 text-[11px] font-semibold text-[#2A654D]">
            {publishedVersion === null ? 'Chưa công bố' : publishedVersion === savedVersion ? 'Đang công bố' : 'Có bản nội bộ mới'}
          </span>}
          <button type="button" className={secondary} aria-label="Đóng thiết lập sơ đồ tổng" disabled={busy} onClick={dismiss}><X size={17} /></button>
        </div>
      </header>
      {!plan ? (
        <div className="p-6 text-sm" role="status">
          {error ? <>{error} <button className={secondary} onClick={reload}>Tải lại</button></>
            : 'Đang tải mặt bằng và sân vật lý…'}
        </div>
      ) : (
        <>
          <div className="grid gap-3 border-b border-[#E3ECE6] bg-[#F8FBF9] px-4 py-3 sm:grid-cols-[minmax(0,1.6fr)_minmax(0,.5fr)_minmax(0,.5fr)_auto] sm:px-6">
            <label className="space-y-1 text-[11px] font-semibold text-[#38594C]">
              <span className="block">Tên mặt bằng</span>
              <input className={input} maxLength={80} value={plan.title} onChange={event => edit(previous => ({ ...previous, title: event.target.value }))} />
            </label>
            <MeterField label="Chiều ngang" min={5} value={plan.widthCm} onChange={widthCm => edit(previous => ({ ...previous, widthCm }))} />
            <MeterField label="Chiều sâu" min={5} value={plan.lengthCm} onChange={lengthCm => edit(previous => ({ ...previous, lengthCm }))} />
            <div className="self-end pb-2 text-xs font-semibold text-[#4F6B5E]">
              {displayNumber.format(plan.widthCm * plan.lengthCm / 10000)} m² · {courts.length}/{source?.units.length ?? 0} sân
            </div>
          </div>
          <div className="grid min-w-0 gap-3 bg-[#F8FBF9] p-3 sm:p-4 xl:grid-cols-[205px_minmax(0,1fr)_224px]">
            <aside aria-label="Sân vật lý và mốc mặt bằng" className="order-2 min-w-0 rounded-2xl border border-[#D7E6DE] bg-white p-3 xl:order-1">
              <h3 className="text-sm font-bold">Sân vật lý</h3>
              <p className="mt-0.5 text-[11px] text-[#546D62]">Chọn sân để đặt lên mặt bằng.</p>
              {createGroup && createModel && (
                <details className="mt-2.5 rounded-xl border border-[#D7E6DE] bg-[#F4FAF6]">
                  <summary className="flex cursor-pointer list-none items-center gap-1.5 px-2.5 py-2 text-xs font-bold text-[#215742]">
                    <Plus size={14} aria-hidden="true" /> Thêm sân vật lý
                  </summary>
                  <div className="space-y-2 border-t border-[#DFEAE3] p-2.5">
                    <label className="block space-y-1 text-[11px] font-semibold text-[#38594C]">
                      <span className="block">Cụm thêm sân</span>
                      <select className={input} value={createGroup.groupId} onChange={event => {
                        setCreateGroupId(event.target.value);
                        setCreateModelCode(null);
                      }} disabled={busy}>
                        {groups.map(group => <option key={group.groupId} value={group.groupId}>{group.groupName}</option>)}
                      </select>
                    </label>
                    <label className="block space-y-1 text-[11px] font-semibold text-[#38594C]">
                      <span className="block">Mẫu bố trí sân mới</span>
                      <select className={input} value={createModel.code} onChange={event => setCreateModelCode(event.target.value)} disabled={busy}>
                        {createModels.map(model => <option key={model.code} value={model.code}>{model.shortTag}</option>)}
                      </select>
                    </label>
                    <div className="grid grid-cols-2 gap-1.5">
                      <label className="block space-y-1 text-[11px] font-semibold text-[#38594C]">
                        <span className="block">Số sân</span>
                        <input className={input} type="number" min={1} max={40} value={createCount} disabled={busy}
                          onChange={event => setCreateCount(event.target.value)} />
                      </label>
                      <label className="block space-y-1 text-[11px] font-semibold text-[#38594C]">
                        <span className="block">Tiền tố mã</span>
                        <input className={input} value={createPrefix} placeholder="SAN_" maxLength={12} disabled={busy}
                          onChange={event => setCreatePrefix(event.target.value)} />
                      </label>
                    </div>
                    <button type="button" className={`${primary} w-full`} disabled={busy || !validCount || versionConflict}
                      onClick={() => void createCourts()}>{inventoryAction === 'ADD' ? 'Đang thêm…' : 'Tạo sân'}</button>
                  </div>
                </details>
              )}
              <div className="mt-3 max-h-[34vh] space-y-2 overflow-auto">
                {groups.map(group => (
                  <details key={group.groupId} open className="rounded-lg border border-[#E0EBE4]">
                    <summary className="flex cursor-pointer list-none items-center justify-between gap-1 rounded-lg bg-[#F5FAF7] px-2 py-2">
                      <span className="min-w-0">
                        <span className="flex items-center gap-1.5 text-xs font-bold">
                          <i className="h-2 w-2 shrink-0 rounded-full" style={{ background: venueSportColor(group.sportCode).lines }} />
                          {group.sportName || group.groupName}
                        </span>
                        <span className="mt-0.5 block truncate text-[10px] text-[#546D62]" title={group.groupName}>{group.groupName}</span>
                      </span>
                      <ChevronDown aria-hidden="true" size={12} className="shrink-0" />
                    </summary>
                    <div className="space-y-0.5 p-1">
                      {unitsByGroup.get(group.groupId)?.map(unit => (
                        <div key={unit.id} className="flex gap-0.5">
                          <button type="button" aria-pressed={selectedId === unit.id} onClick={() => addCourt(unit)} disabled={busy}
                            className="flex min-w-0 flex-1 items-center justify-between gap-1 rounded-md px-1.5 py-1.5 text-left text-xs font-semibold hover:bg-[#EBF5EF] aria-pressed:bg-[#E0F0E7]">
                            <span className="truncate">{unit.unitNumber}</span>
                            {placedIds.has(unit.id) ? <Check size={14} className="shrink-0 text-[#277657]" aria-label="Đã bố trí" />
                              : <Plus size={14} className="shrink-0" aria-label="Đặt lên sơ đồ" />}
                          </button>
                          <button type="button" disabled={busy || versionConflict}
                            aria-label={`Ngừng cho thuê ${unit.unitNumber} · ${unit.groupName}`}
                            title="Ngừng cho thuê sân" onClick={() => { setRetireTarget(unit); setError(''); setNotice(''); }}
                            className="grid h-7 w-7 shrink-0 place-items-center rounded-md text-[#79545C] hover:bg-rose-50 hover:text-rose-800">
                            <Trash2 size={13} aria-hidden="true" />
                          </button>
                        </div>
                      )) ?? <p className="px-1 py-1 text-[11px] text-[#546D62]">Chưa có sân vật lý</p>}
                    </div>
                  </details>
                ))}
                {groups.length === 0 && <p className="text-xs text-[#546D62]">Tạo cụm trong phần quản lý cụm sân để bắt đầu.</p>}
              </div>
              <div className="mt-4 border-t border-[#E0EBE4] pt-3">
                <h3 className="mb-1.5 flex items-center gap-1 text-sm font-bold"><MapPin size={14} aria-hidden="true" /> Mốc mặt bằng</h3>
                <select aria-label="Loại mốc" className={input} value={landmarkType}
                  onChange={event => setLandmarkType(event.target.value as VenueFloorLandmarkType)}>
                  {Object.entries(landmarkStyles).map(([kind, meta]) => <option key={kind} value={kind}>{meta.label}</option>)}
                </select>
                <button type="button" className={`${secondary} mt-2 w-full`} onClick={addLandmark}><Plus size={14} /> Thêm mốc</button>
              </div>
            </aside>
            <div className="order-1 min-w-0 xl:order-2">
              <VenueFloorMap {...plan} widthCm={Math.max(500, Math.min(plan.widthCm, 50000))} lengthCm={Math.max(500, Math.min(plan.lengthCm, 50000))}
                courts={courts} selectedId={selectedId} onSelect={select} onMove={moveItem} issues={issues} editable />
              <p className="mt-2 text-[11px] text-[#546D62]">
                Kéo để di chuyển. Dùng tọa độ và góc xoay để đặt chính xác theo số đo.
              </p>
            </div>
            <aside aria-label="Vị trí và kích thước" className="order-3 rounded-2xl border border-[#D7E6DE] bg-white p-3.5">
              <h3 className="text-sm font-bold">Vị trí và kích thước</h3>
              {selectedItem && selectedId ? (
                <div className="mt-2.5 space-y-3">
                  {selectedUnit && <p className="text-[11px] font-semibold text-[#546D62]">{selectedUnit.unitNumber} · {selectedUnit.sportName || selectedUnit.groupName}{!selectedUnit.publicVisible && ' · Chỉ nội bộ'}</p>}
                  <label className="block space-y-1 text-[11px] font-semibold text-[#38594C]">
                    <span className="block">Tên hiển thị</span>
                    <input className={input} maxLength={48} value={selectedItem.label} onChange={event => updateItem(selectedId, 'label', event.target.value)} />
                  </label>
                  {selectedUnit && selectedModel && (
                    <div className="space-y-1.5 rounded-xl border border-[#DDEAE2] bg-[#F5FAF7] p-2">
                      <label className="block space-y-1 text-[11px] font-semibold text-[#38594C]">
                        <span className="block">Mẫu sân</span>
                        <select className={input} value={selectedModel.code} disabled={busy}
                          onChange={event => updateItem(selectedId, 'modelCode', event.target.value)}>
                          {getCourtSubtypesForSport(selectedUnit.sportCode).map(model => <option key={model.code} value={model.code}>{model.shortTag}</option>)}
                        </select>
                      </label>
                      <p className="text-[11px] text-[#546D62]">{selectedModel.name} · {selectedModel.widthCm / 100} × {selectedModel.lengthCm / 100} m</p>
                      <button type="button" className={`${secondary} w-full`} disabled={busy}
                        onClick={() => edit(previous => ({
                          ...previous, placements: previous.placements.map(court => court.unitId === selectedId
                            ? { ...court, widthCm: selectedModel.widthCm, lengthCm: selectedModel.lengthCm } : court),
                        }))}>Áp dụng kích thước mẫu</button>
                    </div>
                  )}
                  <div className="grid grid-cols-2 gap-2">
                    <MeterField label="Rộng" value={selectedItem.widthCm} min={selectedCourt ? 1 : 0.25} onChange={value => updateItem(selectedId, 'widthCm', value)} />
                    <MeterField label="Dài" value={selectedItem.lengthCm} min={selectedCourt ? 1 : 0.25} onChange={value => updateItem(selectedId, 'lengthCm', value)} />
                    <MeterField label="X" value={selectedItem.xCm} min={selectedCourt ? -500 : 0} onChange={value => updateItem(selectedId, 'xCm', value)} />
                    <MeterField label="Y" value={selectedItem.yCm} min={selectedCourt ? -500 : 0} onChange={value => updateItem(selectedId, 'yCm', value)} />
                  </div>
                  {selectedCourt && (
                    <div className="space-y-1.5">
                      <label className="block space-y-1 text-[11px] font-semibold text-[#38594C]">
                        <span className="flex items-center gap-1"><RotateCcw size={12} aria-hidden="true" /> Góc xoay 360° (°)</span>
                        <input className={input} type="number" min={-360} max={360} step={1} value={selectedCourt.rotationDeg}
                          onChange={event => updateItem(selectedId, 'rotationDeg', Math.round(Number(event.target.value)))} />
                      </label>
                      <input
                        type="range"
                        min={0}
                        max={360}
                        step={1}
                        aria-label="Thanh trượt góc xoay 360 độ"
                        value={((selectedCourt.rotationDeg % 360) + 360) % 360}
                        onChange={event => updateItem(selectedId, 'rotationDeg', Math.round(Number(event.target.value)))}
                        className="w-full cursor-pointer accent-[#205E46]"
                      />
                      <div className="grid grid-cols-4 gap-1">
                        {[[0, '0°'], [45, '45°'], [90, '90°'], [135, '135°'], [180, '180°'], [225, '225°'], [270, '270°'], [315, '315°']].map(([angle, label]) => (
                          <button key={angle} type="button" className={secondary} aria-pressed={((selectedCourt.rotationDeg % 360) + 360) % 360 === angle}
                            onClick={() => updateItem(selectedId, 'rotationDeg', Number(angle))}>{label}</button>
                        ))}
                      </div>
                      <p className="text-[11px] text-[#546D62]">Xoay tự do quanh tâm sân 0°–360° theo chiều kim đồng hồ.</p>
                    </div>
                  )}
                  {issues.has(selectedId) && <p className="rounded-lg bg-rose-50 p-2 text-xs text-rose-800">{issues.get(selectedId)}</p>}
                  <button type="button" className="inline-flex min-h-8 items-center gap-1 text-xs font-semibold text-rose-800 hover:underline"
                    onClick={() => {
                      edit(previous => ({ ...previous, placements: previous.placements.filter(court => court.unitId !== selectedId),
                        landmarks: previous.landmarks.filter(landmark => landmark.id !== selectedId) }));
                      setSelectedId(null);
                    }}>
                    <Trash2 aria-hidden="true" size={13} /> Bỏ khỏi sơ đồ
                  </button>
                </div>
              ) : <p className="mt-2 text-xs text-[#546D62]">Chọn một sân hoặc mốc trên sơ đồ để chỉnh.</p>}
            </aside>
          </div>
          {retireTarget && (
            <div className="mx-4 mb-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-rose-200 bg-rose-50 p-3 sm:mx-6"
              role="group" aria-label="Xác nhận ngừng cho thuê">
              <div>
                <p className="text-sm font-bold text-rose-900">Ngừng cho thuê {retireTarget.unitNumber} · {retireTarget.sportName}</p>
                <p className="text-xs text-rose-800">Sân sẽ rời sơ đồ và lịch đặt mới. Lịch sử đơn vẫn được lưu.</p>
              </div>
              <div className="flex gap-2">
                <button type="button" className={secondary} disabled={busy} onClick={() => setRetireTarget(null)}>Hủy</button>
                <button type="button" className="rounded-lg bg-rose-800 px-3 py-2 text-xs font-semibold text-white disabled:opacity-45"
                  disabled={busy} onClick={() => void retireCourt()}>
                  {inventoryAction === 'RETIRE' ? 'Đang xử lý…' : 'Xác nhận ngừng cho thuê'}
                </button>
              </div>
            </div>
          )}
          <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-[#DDE9E2] px-4 py-3 sm:px-6">
            <div className="min-w-0 space-y-0.5 text-xs" role="status">
              {error && <p className="font-semibold text-rose-800">{error} {versionConflict && <button type="button" className="underline" onClick={reload}>Tải bản mới</button>}</p>}
              {dirty && !error && <p className="font-semibold text-[#546D62]">Có thay đổi chưa lưu.</p>}
              {notice && <p className="font-semibold text-[#216746]">{notice}</p>}
              {issues.size > 0 && <p className="font-semibold text-rose-800">{issues.size} vị trí cần chỉnh trước khi lưu.</p>}
              {issues.size === 0 && !planValid && <p className="font-semibold text-rose-800">Kiểm tra tên, kích thước và góc xoay.</p>}
              {planValid && !canPublish && <p className="text-[#546D62]">Đặt ít nhất một sân đang mở cho khách để công bố.</p>}
              {canPublish && !error && !notice && <p className="text-[#546D62]">Bản nội bộ chỉ dành cho Chủ sân và Staff.</p>}
            </div>
            <div className="flex flex-wrap gap-2">
              {publishedVersion !== null && (
                <button type="button" className={secondary} disabled={!planValid || busy || versionConflict}
                  onClick={() => confirmWithdraw ? void save('UNPUBLISH') : setConfirmWithdraw(true)}>
                  {confirmWithdraw ? 'Xác nhận ẩn cho khách' : 'Ẩn khỏi khách'}
                </button>
              )}
              <button type="button" className={secondary} disabled={!planValid || busy || versionConflict} onClick={() => void save('DRAFT')}>
                {saveAction === 'DRAFT' ? 'Đang lưu…' : 'Lưu bản nội bộ'}
              </button>
              <button type="button" className={primary} disabled={!canPublish || busy || versionConflict} onClick={() => void save('PUBLISH')}>
                {saveAction === 'PUBLISH' ? 'Đang công bố…' : 'Công bố cho khách'}
              </button>
            </div>
          </footer>
        </>
      )}
    </dialog>
  );
}
