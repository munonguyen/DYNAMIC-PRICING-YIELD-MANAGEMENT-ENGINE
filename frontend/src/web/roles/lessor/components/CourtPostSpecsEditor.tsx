import React, { useState } from 'react';
import { Check, Plus, Sparkles, X } from 'lucide-react';
import type { CourtSpecsInfo } from '@shared/types/marketplace';

export interface CourtPostSpecsDraft {
  description: string;
  surface: string;
  lighting: string;
  dimensions: string;
  roofType: string;
  amenities: string[];
  highlightsText: string;
  venueRules: string;
}

export const PRESET_VENUE_AMENITIES = [
  'Bãi đỗ ô tô & xe máy rộng',
  'Phòng thay đồ & Tủ locker',
  'Nhà vệ sinh có vòi tắm nóng lạnh',
  'Mái che chống nắng mưa',
  'Khu nghỉ điều hòa / quạt mát',
  'Quầy cho thuê vợt & bóng',
  'Nước uống lạnh & Trà đá',
  'Wi-Fi miễn phí tốc độ cao',
  'Khu khán đài cổ vũ',
] as const;

export function buildDefaultCourtPostDraft(
  sportName = 'Pickleball',
  capacity = 4,
  existing?: { description?: string; specs?: CourtSpecsInfo }
): CourtPostSpecsDraft {
  const s = existing?.specs;
  return {
    description: existing?.description ?? '',
    surface: s?.surface || 'Mặt sân tiêu chuẩn thi đấu chống trượt, độ nảy chuẩn xác',
    lighting: s?.lighting || 'Hệ thống đèn LED chống chói 550–700 Lux',
    dimensions: s?.dimensions || `Kích thước tiêu chuẩn ${sportName} (${capacity} sân vật lý)`,
    roofType: s?.roofType || 'Không gian thoáng rộng chuẩn thể thao',
    amenities:
      s?.amenities && s.amenities.length > 0
        ? [...s.amenities]
        : ['Bãi đỗ ô tô & xe máy rộng', 'Phòng thay đồ & Tủ locker', 'Nước uống lạnh & Trà đá'],
    highlightsText: (s?.highlights ?? []).join('\n'),
    venueRules: s?.venueRules ?? '',
  };
}

export function draftToCourtSpecs(draft: CourtPostSpecsDraft, checkinMode: string): CourtSpecsInfo {
  const highlights = draft.highlightsText
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);
  const checkinAmenity =
    checkinMode === 'PIN_COUNTER' ? 'Nhận sân bằng PIN 6 số' : 'Check-in mã QR nhanh';
  const amenities = Array.from(
    new Set(
      [...draft.amenities.map((a) => a.trim()).filter(Boolean), checkinAmenity]
    )
  );
  return {
    surface: draft.surface.trim(),
    lighting: draft.lighting.trim(),
    dimensions: draft.dimensions.trim(),
    roofType: draft.roofType.trim(),
    amenities,
    highlights,
    venueRules: draft.venueRules.trim() || undefined,
  };
}

interface CourtPostSpecsEditorProps {
  draft: CourtPostSpecsDraft;
  onChange: (next: CourtPostSpecsDraft) => void;
  compact?: boolean;
}

/**
 * Reusable lessor authoring panel for court post description, surface technical specs, amenities & rules.
 */
export const CourtPostSpecsEditor: React.FC<CourtPostSpecsEditorProps> = ({
  draft,
  onChange,
  compact = false,
}) => {
  const [customAmenity, setCustomAmenity] = useState('');

  const toggleAmenity = (item: string) => {
    const exists = draft.amenities.includes(item);
    onChange({
      ...draft,
      amenities: exists
        ? draft.amenities.filter((a) => a !== item)
        : [...draft.amenities, item],
    });
  };

  const handleAddCustomAmenity = () => {
    const trimmed = customAmenity.trim();
    if (!trimmed) return;
    if (!draft.amenities.includes(trimmed)) {
      onChange({ ...draft, amenities: [...draft.amenities, trimmed] });
    }
    setCustomAmenity('');
  };

  const extraCustomAmenities = draft.amenities.filter(
    (a) => !(PRESET_VENUE_AMENITIES as readonly string[]).includes(a)
  );

  return (
    <div className="space-y-3 text-xs">
      {/* 1. Post Description written by Lessor */}
      <div>
        <label className="mb-1 flex items-center justify-between font-semibold text-[#16422C]">
          <span>Bài viết giới thiệu mặt sân &amp; trải nghiệm tại cơ sở</span>
          <span className="text-[10px] font-normal text-neutral-400">Hiển thị công khai trên trang chi tiết sân</span>
        </label>
        <textarea
          rows={compact ? 3 : 3}
          value={draft.description}
          onChange={(e) => onChange({ ...draft, description: e.target.value })}
          placeholder="Ví dụ: Cụm sân mới phủ Acrylic 7 lớp USAPA êm chân, trần mái che cao 9.5m thoáng mát, hỗ trợ cho thuê vợt Carbon & ghép kèo mỗi tối..."
          className="w-full rounded-xl border border-neutral-200 bg-white px-3 py-2 text-xs leading-relaxed text-[#0F172A] focus:border-[#16422C] focus:outline-none"
        />
      </div>

      {/* 2. Structured Technical Spec Inputs */}
      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
        <div>
          <label className="mb-1 block font-semibold text-neutral-700">
            Chất liệu mặt sân
          </label>
          <input
            type="text"
            value={draft.surface}
            onChange={(e) => onChange({ ...draft, surface: e.target.value })}
            placeholder="VD: Sơn Acrylic 7 lớp USAPA / Thảm Yonex BWF"
            className="w-full rounded-xl border border-neutral-200 bg-white px-3 py-2 text-xs text-[#0F172A]"
          />
        </div>
        <div>
          <label className="mb-1 block font-semibold text-neutral-700">
            Hệ thống chiếu sáng
          </label>
          <input
            type="text"
            value={draft.lighting}
            onChange={(e) => onChange({ ...draft, lighting: e.target.value })}
            placeholder="VD: Đèn LED chống chói 550 Lux"
            className="w-full rounded-xl border border-neutral-200 bg-white px-3 py-2 text-xs text-[#0F172A]"
          />
        </div>
        <div>
          <label className="mb-1 block font-semibold text-neutral-700">
            Kích thước &amp; Không gian biên
          </label>
          <input
            type="text"
            value={draft.dimensions}
            onChange={(e) => onChange({ ...draft, dimensions: e.target.value })}
            placeholder="VD: 13.41m × 6.10m, khoảng lùi cuối sân 3m"
            className="w-full rounded-xl border border-neutral-200 bg-white px-3 py-2 text-xs text-[#0F172A]"
          />
        </div>
        <div>
          <label className="mb-1 block font-semibold text-neutral-700">
            Mái che &amp; Thông gió
          </label>
          <input
            type="text"
            value={draft.roofType}
            onChange={(e) => onChange({ ...draft, roofType: e.target.value })}
            placeholder="VD: Nhà thi đấu có mái che toàn phần cao 9.5m"
            className="w-full rounded-xl border border-neutral-200 bg-white px-3 py-2 text-xs text-[#0F172A]"
          />
        </div>
      </div>

      {/* 3. Interactive Amenity Chips + Custom Tag Input */}
      <div className="space-y-2 rounded-xl border border-neutral-200/80 bg-[#F8FAFC] p-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1 font-semibold text-[#0F172A]">
            <Sparkles className="h-3.5 w-3.5 text-[#16422C]" />
            Tiện ích đi kèm tại cơ sở ({draft.amenities.length} đã chọn)
          </span>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {PRESET_VENUE_AMENITIES.map((item) => {
            const active = draft.amenities.includes(item);
            return (
              <button
                key={item}
                type="button"
                onClick={() => toggleAmenity(item)}
                className={`inline-flex cursor-pointer items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-medium transition ${
                  active
                    ? 'border-[#16422C] bg-[#16422C] text-white'
                    : 'border-neutral-200 bg-white text-neutral-700 hover:border-[#16422C]/50'
                }`}
              >
                {active && <Check className="h-3 w-3" />}
                {item}
              </button>
            );
          })}

          {extraCustomAmenities.map((item) => (
            <button
              key={item}
              type="button"
              onClick={() => toggleAmenity(item)}
              className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-[#16422C] bg-[#E7F7D4] px-2.5 py-1 text-[11px] font-semibold text-[#16422C]"
            >
              <span>{item}</span>
              <X className="h-3 w-3" />
            </button>
          ))}
        </div>

        <div className="flex gap-1.5 pt-1">
          <input
            type="text"
            value={customAmenity}
            onChange={(e) => setCustomAmenity(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                handleAddCustomAmenity();
              }
            }}
            placeholder="Thêm tiện ích khác (VD: Sạc xe điện, Căng vợt tại quầy)..."
            className="flex-1 rounded-xl border border-neutral-200 bg-white px-3 py-1.5 text-[11.5px] text-[#0F172A]"
          />
          <button
            type="button"
            onClick={handleAddCustomAmenity}
            className="inline-flex cursor-pointer items-center gap-1 rounded-xl border border-[#16422C] bg-white px-3 py-1.5 text-[11px] font-bold text-[#16422C] hover:bg-[#16422C] hover:text-white"
          >
            <Plus className="h-3.5 w-3.5" />
            Thêm
          </button>
        </div>
      </div>

      {/* 4. Highlights & Venue Rules */}
      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
        <div>
          <label className="mb-1 block font-semibold text-neutral-700">
            Điểm nổi bật (mỗi dòng 1 ý)
          </label>
          <textarea
            rows={2}
            value={draft.highlightsText}
            onChange={(e) => onChange({ ...draft, highlightsText: e.target.value })}
            placeholder={'Mặt sân mới bảo dưỡng định kỳ\nHỗ trợ ghép kèo tối hàng ngày'}
            className="w-full rounded-xl border border-neutral-200 bg-white px-3 py-2 text-[11.5px] text-[#0F172A]"
          />
        </div>
        <div>
          <label className="mb-1 block font-semibold text-neutral-700">
            Nội quy &amp; Lưu ý cho người chơi
          </label>
          <textarea
            rows={2}
            value={draft.venueRules}
            onChange={(e) => onChange({ ...draft, venueRules: e.target.value })}
            placeholder="VD: Bắt buộc đi giày thể thao đế non-marking; đến trước 10 phút nhận sân..."
            className="w-full rounded-xl border border-neutral-200 bg-white px-3 py-2 text-[11.5px] text-[#0F172A]"
          />
        </div>
      </div>
    </div>
  );
};

