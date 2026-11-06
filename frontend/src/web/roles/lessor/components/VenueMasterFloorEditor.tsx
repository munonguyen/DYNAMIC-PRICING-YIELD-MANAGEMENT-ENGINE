import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronDown, DraftingCompass, MapPin, Plus, RotateCcw, Trash2, X } from 'lucide-react';
import { marketplaceApi } from '@shared/api/marketplaceApi';
import { ApiRequestError } from '@shared/utils/systemMessages';
import { findCourtSubtypeSpec } from '@shared/components/court-floor/sportCourtSpecs';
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
  const groups = useMemo(() => {
    const index = new Map<string, VenueFloorUnit[]>();
    for (const unit of source?.units ?? []) {
      const list = index.get(unit.groupId);
      if (list) list.push(unit);
      else index.set(unit.groupId, [unit]);
    }
    return [...index.values()];
  }, [source]);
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
  const publishedVersion = source?.layout?.publishedVersion ?? null;
  const savedVersion = source?.layout?.version ?? 0;
  const planValid = !!plan?.title.trim() && plan.widthCm >= 500 && plan.widthCm <= 50000
    && plan.lengthCm >= 500 && plan.lengthCm <= 50000 && issues.size === 0
    && plan.placements.every(item => item.label.trim() && item.widthCm >= 100 && item.lengthCm >= 100 && Math.abs(item.rotationDeg) <= 180)
    && plan.landmarks.every(item => item.label.trim() && item.widthCm >= 25 && item.lengthCm >= 25);
  const dirty = !!plan && plan !== savedPlan.current;
  const canPublish = planValid && courts.some(court => court.unit.publicVisible);

  function edit(updater: (previous: VenueFloorPlan) => VenueFloorPlan) {
    if (saveAction) return;
    setPlan(previous => previous ? updater(previous) : previous);
    setNotice('');
    if (!versionConflict) setError('');
  }

  function select(id: string) {
    setSelectedId(id);
  }

  function updateItem(id: string, field: keyof VenueFloorRect | 'label' | 'rotationDeg', value: string | number) {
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
    if (!plan || saveAction) return;
    if (placedIds.has(unit.id)) return select(unit.id);
    if (plan.placements.length >= 160) return setError('Sơ đồ hỗ trợ tối đa 160 sân.');
    const { widthCm, lengthCm } = findCourtSubtypeSpec(unit.sportCode);
    const size = { widthCm, lengthCm };
    const open = firstOpenPosition(plan, size);
    const placement: VenueFloorPlacement = { ...size, ...(open ?? { xCm: 0, yCm: 0 }),
      unitId: unit.id, label: unit.unitNumber, rotationDeg: 0 };
    edit(previous => ({ ...previous, placements: [...previous.placements, placement] }));
    select(unit.id);
    if (!open) setError('Chưa tìm được vị trí trống. Hãy chỉnh kích thước, góc hoặc mặt bằng trước khi lưu.');
  }

  function addLandmark() {
    if (!plan || saveAction) return;
    if (plan.landmarks.length >= 60) return setError('Sơ đồ hỗ trợ tối đa 60 mốc.');
    const size = landmarkType === 'CORRIDOR' ? { widthCm: 180, lengthCm: 600 } : { widthCm: 280, lengthCm: 200 };
    const open = firstOpenPosition(plan, size);
    const landmark: VenueFloorLandmark = { ...size, ...(open ?? { xCm: 0, yCm: 0 }), type: landmarkType,
      id: crypto.randomUUID(), label: landmarkStyles[landmarkType].label };
    edit(previous => ({ ...previous, landmarks: [...previous.landmarks, landmark] }));
    select(landmark.id);
  }

  async function save(action: VenueFloorSave['action']) {
    if (!plan || !planValid || saveAction || (action === 'PUBLISH' && !canPublish)) return;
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
    if (!saveAction && (!dirty || window.confirm('Bỏ các thay đổi chưa lưu trên sơ đồ tổng?'))) onClose();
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
    <dialog ref={dialog} aria-labelledby="venue-master-title" aria-busy={!!saveAction}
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
          <button type="button" className={secondary} aria-label="Đóng thiết lập sơ đồ tổng" disabled={!!saveAction} onClick={dismiss}><X size={17} /></button>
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
              <div className="mt-3 max-h-[38vh] space-y-2 overflow-auto">
                {groups.map(group => (
                  <details key={group[0].groupId} open className="rounded-lg border border-[#E0EBE4]">
                    <summary className="flex cursor-pointer list-none items-center justify-between gap-1 rounded-lg bg-[#F5FAF7] px-2 py-2">
                      <span className="min-w-0">
                        <span className="flex items-center gap-1.5 text-xs font-bold">
                          <i className="h-2 w-2 shrink-0 rounded-full" style={{ background: venueSportColor(group[0].sportCode).lines }} />
                          {group[0].sportName || group[0].groupName}
                        </span>
                        <span className="mt-0.5 block truncate text-[10px] text-[#546D62]" title={group[0].groupName}>{group[0].groupName}</span>
                      </span>
                      <ChevronDown aria-hidden="true" size={12} className="shrink-0" />
                    </summary>
                    <div className="space-y-0.5 p-1">
                      {group.map(unit => (
                        <button key={unit.id} type="button" aria-pressed={selectedId === unit.id} onClick={() => addCourt(unit)}
                          className="flex w-full items-center justify-between gap-1 rounded-md px-1.5 py-1.5 text-left text-xs font-semibold hover:bg-[#EBF5EF] aria-pressed:bg-[#E0F0E7]">
                          <span>{unit.unitNumber}</span>
                          {placedIds.has(unit.id) ? <Check size={14} className="text-[#277657]" aria-label="Đã bố trí" /> : <Plus size={14} aria-label="Thêm sân" />}
                        </button>
                      ))}
                    </div>
                  </details>
                ))}
                {groups.length === 0 && <p className="text-xs text-[#546D62]">Hãy tạo sân vật lý trong phần quản lý cụm sân.</p>}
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
                  <div className="grid grid-cols-2 gap-2">
                    <MeterField label="Rộng" value={selectedItem.widthCm} min={selectedCourt ? 1 : 0.25} onChange={value => updateItem(selectedId, 'widthCm', value)} />
                    <MeterField label="Dài" value={selectedItem.lengthCm} min={selectedCourt ? 1 : 0.25} onChange={value => updateItem(selectedId, 'lengthCm', value)} />
                    <MeterField label="X" value={selectedItem.xCm} min={selectedCourt ? -500 : 0} onChange={value => updateItem(selectedId, 'xCm', value)} />
                    <MeterField label="Y" value={selectedItem.yCm} min={selectedCourt ? -500 : 0} onChange={value => updateItem(selectedId, 'yCm', value)} />
                  </div>
                  {selectedCourt && (
                    <div className="space-y-1.5">
                      <label className="block space-y-1 text-[11px] font-semibold text-[#38594C]">
                        <span className="flex items-center gap-1"><RotateCcw size={12} aria-hidden="true" /> Góc xoay (°)</span>
                        <input className={input} type="number" min={-180} max={180} step={1} value={selectedCourt.rotationDeg}
                          onChange={event => updateItem(selectedId, 'rotationDeg', Math.round(Number(event.target.value)))} />
                      </label>
                      <div className="grid grid-cols-3 gap-1">
                        {[[0, 'Dọc'], [90, 'Ngang'], [45, 'Chéo']].map(([angle, label]) => (
                          <button key={angle} type="button" className={secondary} aria-pressed={selectedCourt.rotationDeg === angle}
                            onClick={() => updateItem(selectedId, 'rotationDeg', angle)}>{label}</button>
                        ))}
                      </div>
                      <p className="text-[11px] text-[#546D62]">Xoay quanh tâm sân. Góc dương theo chiều kim đồng hồ.</p>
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
                <button type="button" className={secondary} disabled={!planValid || !!saveAction || versionConflict}
                  onClick={() => confirmWithdraw ? void save('UNPUBLISH') : setConfirmWithdraw(true)}>
                  {confirmWithdraw ? 'Xác nhận ẩn cho khách' : 'Ẩn khỏi khách'}
                </button>
              )}
              <button type="button" className={secondary} disabled={!planValid || !!saveAction || versionConflict} onClick={() => void save('DRAFT')}>
                {saveAction === 'DRAFT' ? 'Đang lưu…' : 'Lưu bản nội bộ'}
              </button>
              <button type="button" className={primary} disabled={!canPublish || !!saveAction || versionConflict} onClick={() => void save('PUBLISH')}>
                {saveAction === 'PUBLISH' ? 'Đang công bố…' : 'Công bố cho khách'}
              </button>
            </div>
          </footer>
        </>
      )}
    </dialog>
  );
}
