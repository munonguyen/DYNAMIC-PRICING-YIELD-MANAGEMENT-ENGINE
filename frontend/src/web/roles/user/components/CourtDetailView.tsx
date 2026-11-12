import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import {
  Calendar,
  Camera,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock3,
  Compass,
  Layers,
  Lock,
  MessageSquare,
  QrCode,
  Settings,
  ShieldCheck,
  Sun,
} from 'lucide-react';
import type {
  CourtMediaItem,
  CourtServiceCategory,
  PriceQuote,
  PublishedListing,
  RoleCode,
  SlotListingQuote,
} from '@shared/types/marketplace';
import { formatSlotWindow, formatVnd, marketplaceApi } from '@shared/api/marketplaceApi';
import {
  COURT_SERVICE_CATEGORY_LABELS,
  getActiveLessorServices,
} from '@shared/data/courtServicesData';
import { EXPO_EASE, ScrollReveal } from '@shared/components/ui/motionPrimitives';
import { ActionButton } from '@shared/components/ui/FairwayControls';
import { BookingCourtPicker, type BookingCourtPickerControls } from './BookingCourtPicker';
import { CourtShopeeReviewSection } from './CourtShopeeReviewSection';

interface CourtDetailViewProps {
  listing: PublishedListing;
  activeRole?: RoleCode;
  isAuthenticated?: boolean;
  activeSlotStart: string | null;
  activeQuote: PriceQuote | null;
  quoteLoading: boolean;
  countdownLabel: string;
  onBack: () => void;
  onSelectSlot: (listing: PublishedListing, slotStart: string, durationSlots?: number) => void;
  courtPicker: BookingCourtPickerControls;
  onProceedToHold: () => void;
  onOpenVenueChat: (listing: PublishedListing) => void;
  onFilterByProvider: (venueName: string) => void;
  onOpenLessorShop?: (providerId: string) => void;
  selectedServiceQuantities?: Record<string, number>;
  onChangeServiceQuantity?: (serviceId: string, nextQty: number) => void;
  onClearServices?: () => void;
  onOpenManageServicesInternal?: () => void;
  onUploadCourtPhoto?: (
    groupId: string,
    file: File,
    caption: string,
    isCover: boolean
  ) => Promise<{ persistedToBackend: boolean }>;
  onSetCoverCourtPhoto?: (groupId: string, mediaId: string) => Promise<void>;
  onDeleteCourtPhoto?: (groupId: string, mediaId: string) => Promise<void>;
}

function getVnTodayIso(): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Ho_Chi_Minh',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}

function addDaysIso(isoDate: string, days: number): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return dt.toISOString().slice(0, 10);
}

function formatShortVnDate(isoDate: string): string {
  const [, m, d] = isoDate.split('-');
  return `${d}/${m}`;
}

function parseIsoYearMonth(isoDate: string): { year: number; month: number } {
  const [y, m] = isoDate.split('-').map(Number);
  return { year: y, month: m };
}

function diffDaysIso(fromIso: string, toIso: string): number {
  const [y1, m1, d1] = fromIso.split('-').map(Number);
  const [y2, m2, d2] = toIso.split('-').map(Number);
  return Math.round((Date.UTC(y2, m2 - 1, d2) - Date.UTC(y1, m1 - 1, d1)) / 86_400_000);
}

const VN_WEEKDAYS_LONG = [
  'Chủ nhật',
  'Thứ 2',
  'Thứ 3',
  'Thứ 4',
  'Thứ 5',
  'Thứ 6',
  'Thứ 7',
] as const;

function formatFullVnDateDisplay(isoDate: string, todayIso: string): {
  weekdayDate: string;
  relativeBadge: string | null;
} {
  const [y, m, d] = isoDate.split('-').map(Number);
  const dayOfWeek = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  const dd = String(d).padStart(2, '0');
  const mm = String(m).padStart(2, '0');
  const delta = diffDaysIso(todayIso, isoDate);
  const relativeBadge =
    delta === 0 ? 'Hôm nay' : delta === 1 ? 'Ngày mai' : delta === 2 ? 'Ngày kia' : `+${delta} ngày`;
  return {
    weekdayDate: `${VN_WEEKDAYS_LONG[dayOfWeek]}, ${dd}/${mm}/${y}`,
    relativeBadge,
  };
}

function buildCalendarMonthCells(year: number, month: number): Array<{
  iso: string;
  day: number;
  inMonth: boolean;
  isWeekend: boolean;
}> {
  const firstDayDow = new Date(Date.UTC(year, month - 1, 1)).getUTCDay(); // 0=Sun..6=Sat
  const mondayOffset = (firstDayDow + 6) % 7; // Monday-first: Mon=0..Sun=6
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const totalCells = Math.ceil((mondayOffset + daysInMonth) / 7) * 7;

  return Array.from({ length: totalCells }, (_, idx) => {
    const dt = new Date(Date.UTC(year, month - 1, 1 - mondayOffset + idx));
    const iso = dt.toISOString().slice(0, 10);
    const dow = dt.getUTCDay();
    return {
      iso,
      day: dt.getUTCDate(),
      inMonth: dt.getUTCFullYear() === year && dt.getUTCMonth() + 1 === month,
      isWeekend: dow === 0 || dow === 6,
    };
  });
}

function formatCompactTimeWindow(startIso: string, endIso: string): string {
  const fmt = new Intl.DateTimeFormat('vi-VN', {
    timeZone: 'Asia/Ho_Chi_Minh',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
  return `${fmt.format(new Date(startIso))} – ${fmt.format(new Date(endIso))}`;
}

const PERIOD_LABELS: Record<'MORNING' | 'AFTERNOON' | 'EVENING', string> = {
  MORNING: 'Ca sáng',
  AFTERNOON: 'Ca chiều',
  EVENING: 'Ca tối cao điểm',
};

export const CourtDetailView: React.FC<CourtDetailViewProps> = ({
  listing,
  activeRole = 'USER',
  isAuthenticated = false,
  activeSlotStart,
  activeQuote,
  quoteLoading,
  countdownLabel,
  onBack,
  onSelectSlot,
  courtPicker,
  onProceedToHold,
  onOpenVenueChat,
  onFilterByProvider,
  onOpenLessorShop,
  selectedServiceQuantities = {},
  onChangeServiceQuantity,
  onClearServices,
  onOpenManageServicesInternal,
  onUploadCourtPhoto,
  onSetCoverCourtPhoto,
  onDeleteCourtPhoto,
}) => {
  const mediaList: CourtMediaItem[] =
    listing.galleryMedia && listing.galleryMedia.length > 0
      ? listing.galleryMedia
      : (listing.galleryImages && listing.galleryImages.length > 0
          ? listing.galleryImages
          : [listing.imageUrl || '/images/real-pickleball-outdoor.jpg']
        ).map((url, idx) => ({
          mediaId: `static-${listing.groupId}-${idx}`,
          groupId: listing.groupId,
          url,
          caption:
            listing.galleryCaptions?.[idx] ||
            'Ảnh chủ sân chụp trực tiếp • Góc nhìn thực tế tại cơ sở',
          sourceType: 'STATIC_ASSET',
          isCover: idx === 0,
        }));

  const gallery = mediaList.map((m) => m.url);

  const [activeImageIdx, setActiveImageIdx] = useState<number>(0);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [photoCaption, setPhotoCaption] = useState<string>('');
  const [markAsCover, setMarkAsCover] = useState<boolean>(true);
  const [uploadingPhoto, setUploadingPhoto] = useState<boolean>(false);
  const [uploadNotice, setUploadNotice] = useState<string | null>(null);
  const [serviceCatFilter, setServiceCatFilter] = useState<CourtServiceCategory | 'ALL'>('ALL');
  const [localServiceQty, setLocalServiceQty] = useState<Record<string, number>>({});
  const servicesTrackRef = useRef<HTMLDivElement | null>(null);

  // Unified Left Stage: Interactive 3D/2D Model beside Slot Selector vs Photo Gallery
  const [leftStageMode, setLeftStageMode] = useState<'MODEL' | 'PHOTOS'>('MODEL');

  // Calendar Date Picker & Multi-Hour Duration State
  const todayIso = useMemo(() => getVnTodayIso(), []);
  const tomorrowIso = useMemo(() => addDaysIso(todayIso, 1), [todayIso]);
  const maxAdvanceDays = Math.max(1, listing.maxAdvanceDays ?? (listing.allowNextMonthBooking ? 45 : 3));
  const allowNextMonth = Boolean(listing.allowNextMonthBooking);
  const maxDateIso = useMemo(() => addDaysIso(todayIso, maxAdvanceDays), [todayIso, maxAdvanceDays]);

  const maxDurationHours = Math.max(1, Math.min(8, listing.maxDurationHours ?? 5));
  const [selectedDateIso, setSelectedDateIso] = useState<string>(todayIso);
  const [calendarOpen, setCalendarOpen] = useState<boolean>(false);
  const [calendarMonth, setCalendarMonth] = useState<{ year: number; month: number }>(() =>
    parseIsoYearMonth(todayIso)
  );
  const [durationSlots, setDurationSlots] = useState<number>(1);
  const [dateSlots, setDateSlots] = useState<SlotListingQuote[]>(() => listing.upcomingSlots);
  const [slotsLoading, setSlotsLoading] = useState<boolean>(false);
  const [slotsError, setSlotsError] = useState<string>('');

  const minMonthYm = useMemo(() => parseIsoYearMonth(todayIso), [todayIso]);
  const maxMonthYm = useMemo(() => parseIsoYearMonth(maxDateIso), [maxDateIso]);
  const canPrevMonth =
    calendarMonth.year > minMonthYm.year ||
    (calendarMonth.year === minMonthYm.year && calendarMonth.month > minMonthYm.month);
  const canNextMonth =
    calendarMonth.year < maxMonthYm.year ||
    (calendarMonth.year === maxMonthYm.year && calendarMonth.month < maxMonthYm.month);

  const calendarCells = useMemo(
    () => buildCalendarMonthCells(calendarMonth.year, calendarMonth.month),
    [calendarMonth.year, calendarMonth.month]
  );

  const selectedDateDisplay = useMemo(
    () => formatFullVnDateDisplay(selectedDateIso, todayIso),
    [selectedDateIso, todayIso]
  );

  const selectDateSafely = (nextIso: string, closePopover = false) => {
    if (nextIso < todayIso || nextIso > maxDateIso) return;
    setSelectedDateIso(nextIso);
    setCalendarMonth(parseIsoYearMonth(nextIso));
    if (closePopover) setCalendarOpen(false);
  };

  const shiftCalendarMonth = (delta: -1 | 1) => {
    setCalendarMonth((prev) => {
      const dt = new Date(Date.UTC(prev.year, prev.month - 1 + delta, 1));
      return { year: dt.getUTCFullYear(), month: dt.getUTCMonth() + 1 };
    });
  };

  useEffect(() => {
    setSelectedDateIso(todayIso);
    setCalendarMonth(parseIsoYearMonth(todayIso));
    setCalendarOpen(false);
    setDurationSlots(1);
    setLeftStageMode('MODEL');
  }, [listing.groupId, todayIso]);

  useEffect(() => {
    if (durationSlots > maxDurationHours) {
      setDurationSlots(maxDurationHours);
    }
  }, [durationSlots, maxDurationHours]);

  const onSelectSlotRef = useRef(onSelectSlot);
  onSelectSlotRef.current = onSelectSlot;
  const activeSlotStartRef = useRef(activeSlotStart);
  activeSlotStartRef.current = activeSlotStart;
  const activeQuoteRef = useRef(activeQuote);
  activeQuoteRef.current = activeQuote;

  useEffect(() => {
    const controller = new AbortController();
    setSlotsLoading(true);
    setSlotsError('');
    marketplaceApi
      .getGroupSlotsForDate(listing.groupId, selectedDateIso, durationSlots, controller.signal)
      .then((fetched) => {
        if (controller.signal.aborted) return;
        setDateSlots(fetched);
        const currentStart = activeSlotStartRef.current;
        const currentQuoteDuration = activeQuoteRef.current?.durationSlots ?? 1;
        const matchCurrent = fetched.find((s) => s.slotStart === currentStart && s.availableCourts > 0);
        if (!matchCurrent) {
          const firstAvail = fetched.find((s) => s.availableCourts > 0);
          if (firstAvail) {
            onSelectSlotRef.current(listing, firstAvail.slotStart, durationSlots);
          }
        } else if (currentQuoteDuration !== durationSlots || activeQuoteRef.current?.groupId !== listing.groupId) {
          onSelectSlotRef.current(listing, matchCurrent.slotStart, durationSlots);
        }
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
        setSlotsError(err instanceof Error ? err.message : 'Không tải được lịch trống của ngày đã chọn.');
      })
      .finally(() => {
        if (!controller.signal.aborted) setSlotsLoading(false);
      });
    return () => controller.abort();
  }, [listing, selectedDateIso, durationSlots]);

  const scrollServicesBy = (deltaX: number) => {
    servicesTrackRef.current?.scrollBy({ left: deltaX, behavior: 'smooth' });
  };

  const effectiveServiceQty = onChangeServiceQuantity
    ? selectedServiceQuantities
    : localServiceQty;

  const updateServiceQty = (serviceId: string, nextQty: number) => {
    const safeQty = Math.max(0, nextQty);
    if (onChangeServiceQuantity) {
      onChangeServiceQuantity(serviceId, safeQty);
    } else {
      setLocalServiceQty((prev) => {
        const next = { ...prev };
        if (safeQty === 0) delete next[serviceId];
        else next[serviceId] = safeQty;
        return next;
      });
    }
  };

  const clearAllSelectedServices = () => {
    if (onClearServices) {
      onClearServices();
    } else {
      setLocalServiceQty({});
    }
  };

  const canManagePhotos =
    Boolean(onUploadCourtPhoto) &&
    (activeRole === 'MANAGER' || activeRole === 'STAFF' || activeRole === 'ADMIN');

  useLayoutEffect(() => {
    const snapTop = () => {
      const html = document.documentElement;
      const prevBehavior = html.style.scrollBehavior;
      html.style.scrollBehavior = 'auto';
      window.scrollTo(0, 0);
      html.scrollTop = 0;
      document.body.scrollTop = 0;
      window.requestAnimationFrame(() => {
        window.scrollTo(0, 0);
        html.scrollTop = 0;
        html.style.scrollBehavior = prevBehavior;
      });
    };
    snapTop();
    const t = window.setTimeout(snapTop, 80);
    return () => window.clearTimeout(t);
  }, [listing.groupId]);

  useEffect(() => {
    setActiveImageIdx(0);
    setUploadNotice(null);
  }, [listing.groupId]);

  useEffect(() => {
    if (activeImageIdx >= mediaList.length) {
      setActiveImageIdx(0);
    }
  }, [activeImageIdx, mediaList.length]);

  const activeMedia = mediaList[activeImageIdx] ?? mediaList[0];

  const handlePhotoUploadSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedFile || !onUploadCourtPhoto) return;
    setUploadingPhoto(true);
    setUploadNotice(null);
    try {
      const result = await onUploadCourtPhoto(
        listing.groupId,
        selectedFile,
        photoCaption || 'Ảnh chủ sân vừa chụp cập nhật • Thực tế mặt sân hôm nay',
        markAsCover
      );
      setSelectedFile(null);
      setPhotoCaption('');
      setActiveImageIdx(0);
      setUploadNotice(
        result.persistedToBackend
          ? 'Đã tải lên và lưu trữ ảnh cụm sân thành công.'
          : 'Đã lưu ảnh thực tế vào bộ nhớ phiên để xem trước.'
      );
    } catch {
      setUploadNotice('Không thể đọc hoặc lưu tệp ảnh. Vui lòng chọn ảnh JPEG, PNG hoặc WebP dưới 10MB.');
    } finally {
      setUploadingPhoto(false);
    }
  };

  const provider = listing.provider;

  const displayedSlots = dateSlots;
  const selectedSlotObj: SlotListingQuote | undefined =
    displayedSlots.find((s) => s.slotStart === activeSlotStart) ??
    displayedSlots.find((s) => s.availableCourts > 0) ??
    displayedSlots[0] ??
    listing.upcomingSlots.find((s) => s.slotStart === activeSlotStart) ??
    listing.upcomingSlots[0];

  const hasAnyAvailable = displayedSlots.some((s) => s.availableCourts > 0);
  const physicalUnitsCount =
    listing.totalUnits && listing.totalUnits > 0
      ? listing.totalUnits
      : displayedSlots[0]?.totalCapacity ?? listing.upcomingSlots[0]?.totalCapacity ?? 1;
  const effectivePrice =
    activeQuote &&
    activeListingMatches(activeQuote, listing) &&
    (activeQuote.durationSlots ?? 1) === durationSlots
      ? activeQuote.currentPrice
      : selectedSlotObj?.currentDynamicPrice ?? listing.basePrice * durationSlots;
  const depositAmount = Math.floor((effectivePrice * listing.depositPercent) / 100);
  const totalSelectedMinutes = listing.slotMinutes * durationSlots;
  const durationBadgeLabel =
    totalSelectedMinutes % 60 === 0
      ? `${totalSelectedMinutes / 60} giờ`
      : `${totalSelectedMinutes} phút`;

  const availableServices = getActiveLessorServices(listing);
  const filteredServices =
    serviceCatFilter === 'ALL'
      ? availableServices
      : availableServices.filter((s) => s.category === serviceCatFilter);
  const selectedServiceItems = availableServices
    .map((service) => ({ service, quantity: effectiveServiceQty[service.id] ?? 0 }))
    .filter((entry) => entry.quantity > 0);
  const totalSelectedServiceCount = selectedServiceItems.reduce(
    (sum, item) => sum + item.quantity,
    0
  );
  const addOnsTotal = selectedServiceItems.reduce(
    (sum, item) => sum + item.service.unitPrice * item.quantity,
    0
  );
  const grandTotal = effectivePrice + addOnsTotal;

  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.32, ease: EXPO_EASE }}
      className="space-y-6"
    >
      {/* Top Breadcrumb & Escrow Accountability Strip — cleanly separated below floating FairwayHeader */}
      <nav
        aria-label="Điều hướng chi tiết sân"
        className="flex flex-wrap items-center justify-between gap-3 border-b border-neutral-200/80 pb-4"
      >
        <div className="flex min-w-0 items-center gap-2.5 text-xs text-neutral-500">
          <ActionButton variant="outline" size="sm" arrow="back" onClick={onBack}>
            Quay lại danh sách sân
          </ActionButton>
          <span className="hidden text-neutral-300 sm:inline">/</span>
          <span className="hidden font-medium text-neutral-500 sm:inline">
            {listing.sportName}
          </span>
          <span className="hidden text-neutral-300 md:inline">/</span>
          <span className="hidden max-w-[280px] truncate font-semibold text-[#0F172A] md:inline lg:max-w-[420px]">
            {listing.groupName}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-[#16422C]/15 bg-[#E7F7D4]/85 px-3 py-1 font-semibold text-[#16422C]">
            ✓ Sàn trung gian bảo vệ cọc 100%
          </span>
          {([listing.district, listing.city].filter(Boolean).join(', ') || listing.sportName) && (
            <span className="font-medium text-neutral-500">
              {[listing.district, listing.city, listing.sportName].filter(Boolean).join(' • ')}
            </span>
          )}
        </div>
      </nav>

      {/* ===================================================================== */}
      {/* UNIFIED 12-COL BOOKING STUDIO: LEFT COURT MODEL <-> RIGHT SLOT/FILTER */}
      {/* ===================================================================== */}
      <div className="grid grid-cols-1 gap-7 rounded-[30px] border border-neutral-200/90 bg-white p-5 sm:p-8 shadow-[0_20px_54px_rgba(15,23,42,0.06)] lg:grid-cols-12 lg:items-start">
        {/* LEFT 7 COLS ON DESKTOP (SECOND ON MOBILE SO DATE/SLOTS APPEAR FIRST): COURT MODEL + GALLERY */}
        <div className="order-2 lg:order-1 lg:col-span-7 flex flex-col gap-4">
          {/* Mode Switcher Bar: Court Model (left of time slots) vs Photos */}
          <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-2xl border border-[#DCE7E0] bg-[#F8FBF9] px-3.5 py-2.5">
            <div className="inline-flex items-center gap-1.5 rounded-xl bg-white p-1 border border-[#DCE7E0]">
              <button
                type="button"
                onClick={() => setLeftStageMode('MODEL')}
                className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                  leftStageMode === 'MODEL'
                    ? 'bg-[#16422C] text-white shadow-xs'
                    : 'text-[#16422C] hover:bg-[#F4F8F4]'
                }`}
              >
                <Compass className="h-3.5 w-3.5" />
                Sơ đồ chọn vị trí sân (3D/2D)
              </button>
              <button
                type="button"
                onClick={() => setLeftStageMode('PHOTOS')}
                className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                  leftStageMode === 'PHOTOS'
                    ? 'bg-[#16422C] text-white shadow-xs'
                    : 'text-[#0F172A] hover:bg-[#F4F8F4]'
                }`}
              >
                <Camera className="h-3.5 w-3.5" />
                Ảnh thực tế ({gallery.length})
              </button>
            </div>

            <div className="flex items-center gap-2 text-[11px] font-medium text-[#476458]">
              <span>
                {leftStageMode === 'MODEL'
                  ? `Đang lọc sân trống suốt ${durationBadgeLabel}`
                  : 'Ảnh chủ sân chụp trực tiếp'}
              </span>
            </div>
          </div>

          {leftStageMode === 'MODEL' ? (
            <div className="space-y-3.5">
              {selectedSlotObj ? (
                <BookingCourtPicker
                  key={`${listing.groupId}:${selectedSlotObj.slotStart}:${durationSlots}`}
                  listing={listing}
                  slotStart={selectedSlotObj.slotStart}
                  durationSlots={durationSlots}
                  controls={courtPicker}
                  embeddedMode
                />
              ) : (
                <div className="rounded-2xl border border-dashed border-[#DCEAE7] bg-[#FAFDFC] p-8 text-center text-xs text-[#526674]">
                  Chọn một khung giờ trống bên phải để xem sơ đồ vị trí sân trống suốt {durationBadgeLabel}.
                </div>
              )}

              {/* Quick Photo Thumbnail Strip right under the Model so photos remain 1-click accessible */}
              <div className="flex items-center justify-between gap-3 rounded-2xl border border-neutral-200/80 bg-white px-3.5 py-2.5">
                <div className="flex items-center gap-2 min-w-0">
                  <div className="flex items-center gap-1.5">
                    {mediaList.slice(0, 4).map((m, idx) => (
                      <button
                        key={m.mediaId}
                        type="button"
                        onClick={() => {
                          setActiveImageIdx(idx);
                          setLeftStageMode('PHOTOS');
                        }}
                        title={m.caption || 'Xem ảnh thực tế sân'}
                        className="h-11 w-14 shrink-0 cursor-pointer overflow-hidden rounded-xl border border-neutral-200 transition hover:border-[#16422C] hover:scale-105"
                      >
                        <img src={m.url} alt="" className="h-full w-full object-cover" />
                      </button>
                    ))}
                  </div>
                  <div className="hidden sm:block min-w-0 pl-1">
                    <div className="text-[11px] font-bold text-[#0F172A] truncate">
                      Xem ảnh thực tế cụm sân ({gallery.length} ảnh)
                    </div>
                    <div className="text-[10.5px] text-neutral-500 truncate">
                      Bấm vào ảnh để phóng to góc nhìn thực tế tại cơ sở
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setLeftStageMode('PHOTOS')}
                  className="shrink-0 cursor-pointer rounded-full border border-[#16422C]/25 bg-[#F4F8F4] px-3 py-1.5 text-[11px] font-bold text-[#16422C] hover:bg-[#E7F7D4]"
                >
                  {canManagePhotos ? 'Xem / Tải ảnh →' : 'Mở thư viện ảnh →'}
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-3.5">
              <div className="relative h-72 sm:h-[376px] w-full overflow-hidden rounded-[24px] bg-neutral-100">
                <img
                  src={gallery[activeImageIdx] ?? gallery[0]}
                  alt={`${listing.groupName} - Ảnh ${activeImageIdx + 1}`}
                  className="h-full w-full object-cover transition-all duration-500"
                />

                <div className="absolute left-3.5 top-3.5 flex flex-wrap gap-2">
                  <span className="rounded-full bg-white/95 px-3 py-1 text-xs font-semibold text-[#0F172A] shadow-xs">
                    {listing.sportName}
                  </span>
                  {listing.architecturalBadge && (
                    <span className="rounded-full bg-black/65 px-3 py-1 text-xs font-medium text-white backdrop-blur-xs">
                      {listing.architecturalBadge}
                    </span>
                  )}
                </div>

                <span className="absolute bottom-3.5 right-3.5 rounded-full bg-black/65 px-3 py-1 tabular-nums text-xs font-medium text-white backdrop-blur-xs">
                  Ảnh {activeImageIdx + 1}/{gallery.length}
                </span>
              </div>

              {/* Authentic Owner-Photo Caption Strip */}
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[#16422C]/15 bg-[#F4F8F4] px-3.5 py-2.5 text-xs">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="shrink-0 rounded-full bg-[#16422C] px-2.5 py-0.5 text-[10px] font-semibold text-[#E7F7D4]">
                    {activeMedia?.sourceType === 'LOCAL_DISK'
                      ? 'Ảnh chủ sân (BE)'
                      : activeMedia?.sourceType === 'CLIENT_PREVIEW'
                        ? 'Ảnh vừa tải lên'
                        : 'Ảnh thực tế tại sân'}
                  </span>
                  <span className="truncate font-medium text-[#0F172A]">
                    {activeMedia?.caption || 'Ảnh chủ sân chụp trực tiếp tại cơ sở'}
                  </span>
                </div>
                {canManagePhotos &&
                  activeMedia &&
                  !activeMedia.isCover &&
                  onSetCoverCourtPhoto && (
                    <button
                      type="button"
                      onClick={() => onSetCoverCourtPhoto(listing.groupId, activeMedia.mediaId)}
                      className="shrink-0 rounded-full bg-white border border-neutral-200 px-2.5 py-1 text-[11px] font-semibold text-[#16422C] hover:border-[#16422C]"
                    >
                      Đặt làm ảnh bìa
                    </button>
                  )}
              </div>

              {/* Multi-photo Thumbnail Strip */}
              {mediaList.length > 1 && (
                <div className="grid grid-cols-3 gap-3 sm:grid-cols-4">
                  {mediaList.map((media, idx) => {
                    const active = idx === activeImageIdx;
                    const isRemovable =
                      canManagePhotos &&
                      onDeleteCourtPhoto &&
                      !media.mediaId.startsWith('static-');
                    return (
                      <div key={media.mediaId} className="relative group">
                        <button
                          type="button"
                          onClick={() => setActiveImageIdx(idx)}
                          className={`w-full h-20 sm:h-22 overflow-hidden rounded-2xl border-2 transition-all block ${
                            active
                              ? 'border-[#16422C] ring-2 ring-[#16422C]/25'
                              : 'border-transparent opacity-75 hover:opacity-100'
                          }`}
                        >
                          <img
                            src={media.url}
                            alt={`${listing.groupName} góc nhìn ${idx + 1}`}
                            className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                          />
                        </button>
                        {media.isCover && (
                          <span className="pointer-events-none absolute left-1.5 top-1.5 rounded-full bg-[#16422C]/90 px-2 py-0.5 text-[9px] font-semibold text-[#E7F7D4]">
                            Bìa
                          </span>
                        )}
                        {isRemovable && (
                          <button
                            type="button"
                            title="Xóa ảnh đã tải lên"
                            onClick={() => onDeleteCourtPhoto(listing.groupId, media.mediaId)}
                            className="absolute right-1.5 top-1.5 rounded-full bg-black/75 px-1.5 py-0.5 text-[10px] font-bold text-white opacity-0 transition-opacity group-hover:opacity-100 hover:bg-rose-600"
                          >
                            ✕
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Lessor / Admin Photo Upload Panel */}
              {canManagePhotos && (
                <form
                  onSubmit={handlePhotoUploadSubmit}
                  className="rounded-2xl border border-[#16422C]/25 bg-white p-4 space-y-3"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-[#16422C]">
                      Tải thêm ảnh thực tế do Chủ sân chụp
                    </span>
                    <span className="rounded-full bg-[#F4F8F4] px-2.5 py-0.5 text-[10px] font-semibold text-[#204E18]">
                      Ảnh thực tế đã kiểm duyệt
                    </span>
                  </div>

                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                    <label className="flex cursor-pointer items-center justify-center rounded-xl border border-dashed border-neutral-300 bg-[#F8F9FA] px-3 py-2 text-xs font-medium text-[#0F172A] hover:border-[#16422C]">
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        onChange={(e) => setSelectedFile(e.target.files?.[0] ?? null)}
                        className="sr-only"
                      />
                      <span className="truncate">
                        {selectedFile ? selectedFile.name : 'Chọn ảnh sân (JPG/PNG/WebP)…'}
                      </span>
                    </label>

                    <input
                      type="text"
                      value={photoCaption}
                      onChange={(e) => setPhotoCaption(e.target.value)}
                      placeholder="Chú thích góc chụp (VD: Mặt sân buổi chiều)…"
                      className="rounded-xl border border-neutral-200 bg-[#F8F9FA] px-3 py-2 text-xs text-[#0F172A]"
                    />
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label className="inline-flex items-center gap-2 text-xs text-neutral-600 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={markAsCover}
                        onChange={(e) => setMarkAsCover(e.target.checked)}
                        className="rounded border-neutral-300 accent-[#16422C]"
                      />
                      Đặt làm ảnh đại diện đầu trang
                    </label>

                    <ActionButton
                      type="submit"
                      variant="forest"
                      size="sm"
                      disabled={!selectedFile || uploadingPhoto}
                    >
                      {uploadingPhoto ? 'Đang lưu ảnh…' : 'Lưu ảnh lên hệ thống'}
                    </ActionButton>
                  </div>

                  {uploadNotice && (
                    <div className="rounded-xl bg-[#E7F7D4] px-3 py-2 text-[11px] font-medium text-[#204E18]">
                      {uploadNotice}
                    </div>
                  )}
                </form>
              )}
            </div>
          )}

          {/* Bottom-Anchored Architectural & Facility Highlights Card (balances Left Col height) */}
          <div className="mt-auto rounded-2xl border border-[#DCE7E0] bg-[#F8FBF9] p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-bold uppercase tracking-wider text-[#16422C]">
                Thông số cụm sân &amp; Tiêu chuẩn mặt bằng
              </span>
              <span className="rounded-full bg-white px-2.5 py-0.5 text-[10.5px] font-semibold text-[#16422C] border border-[#DCE7E0] tabular-nums">
                {physicalUnitsCount} sân vật lý • {listing.slotMinutes}p/ca
              </span>
            </div>

            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 text-xs">
              <div className="flex items-start gap-2.5 rounded-xl border border-white bg-white px-3 py-2.5 shadow-2xs">
                <Layers className="mt-0.5 h-4 w-4 shrink-0 text-[#16422C]" />
                <div className="min-w-0">
                  <div className="text-[10.5px] font-medium text-neutral-500">Bề mặt thi đấu</div>
                  <div className="mt-0.5 truncate font-semibold text-[#0F172A]">
                    {listing.specs?.surface || `Mặt sân tiêu chuẩn ${listing.sportName}`}
                  </div>
                </div>
              </div>

              <div className="flex items-start gap-2.5 rounded-xl border border-white bg-white px-3 py-2.5 shadow-2xs">
                <Sun className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                <div className="min-w-0">
                  <div className="text-[10.5px] font-medium text-neutral-500">Hệ thống chiếu sáng</div>
                  <div className="mt-0.5 truncate font-semibold text-[#0F172A]">
                    {listing.specs?.lighting || 'Đèn LED chống chói tiêu chuẩn thi đấu'}
                  </div>
                </div>
              </div>
            </div>

            {listing.specs?.amenities && listing.specs.amenities.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                {listing.specs.amenities.slice(0, 4).map((item) => (
                  <span
                    key={item}
                    className="inline-flex items-center gap-1 rounded-full border border-[#DCE7E0] bg-white px-2.5 py-0.5 text-[11px] font-medium text-neutral-700"
                  >
                    <CheckCircle2 className="h-3 w-3 text-[#16422C]" />
                    {item}
                  </span>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* RIGHT 5 COLS ON DESKTOP (FIRST ON MOBILE): TITLE, DYNAMIC PRICE, DATE/DURATION FILTER, SLOTS & CTA */}
        <div className="order-1 lg:order-2 lg:col-span-5 flex flex-col justify-between gap-4">
          <div>
            {/* Rating, Availability & Horizon Badges */}
            <div className="flex flex-wrap items-center gap-2 text-xs">
              {provider && (
                <span className="rounded-full bg-[#16422C] px-3 py-0.5 font-semibold text-[#E7F7D4]">
                  {provider.badge}
                </span>
              )}
              <span
                className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 font-semibold tabular-nums ${
                  (listing.reviewCount ?? 0) > 0
                    ? 'bg-amber-50 text-amber-700 border border-amber-200/80'
                    : 'bg-neutral-100 text-neutral-600 border border-neutral-200'
                }`}
              >
                ★ {(listing.avgRating ?? listing.rating ?? 0).toFixed(1)} ({listing.reviewCount ?? 0} đánh giá)
              </span>
              <span
                className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                  hasAnyAvailable
                    ? 'bg-[#E7F7D4] text-[#204E18]'
                    : 'bg-rose-50 text-rose-700 border border-rose-200'
                }`}
              >
                {hasAnyAvailable ? 'Còn sân trống' : 'Kín ca này'}
              </span>
              <span className="rounded-full border border-neutral-200 bg-[#F8FAFC] px-2.5 py-0.5 text-[10.5px] font-semibold text-neutral-600">
                Thuê tối đa {maxDurationHours}h
              </span>
            </div>

            <h2 className="mt-2.5 text-xl sm:text-2xl font-bold tracking-[-0.02em] leading-snug text-[#0F172A]">
              {listing.groupName}
            </h2>

            <p className="mt-1 text-xs text-neutral-500">
              <strong className="text-[#0F172A]">{listing.venueAddress}</strong> •{' '}
              {listing.checkinMode === 'QR_STAFF'
                ? 'Vé QR quầy'
                : 'Mã PIN 6 số'}
            </p>

            {/* Shopee-style Price Box (Block Duration + Selected Unit + Add-ons) */}
            <div className="mt-4 rounded-2xl border border-[#16422C]/20 bg-[#F4F8F4] p-4">
              <div className="flex flex-wrap items-end justify-between gap-2.5">
                <div>
                  <div className="text-[11.5px] font-medium text-neutral-600">
                    {addOnsTotal > 0
                      ? `Tổng (${durationBadgeLabel} sân + ${totalSelectedServiceCount} dịch vụ)`
                      : `Giá thuê ${durationBadgeLabel} (${selectedSlotObj ? formatCompactTimeWindow(selectedSlotObj.slotStart, selectedSlotObj.slotEnd) : `${listing.slotMinutes}p/ca`})`}
                  </div>
                  <div className="mt-0.5 flex items-baseline gap-2">
                    <span className="tabular-nums text-2xl sm:text-3xl font-bold text-[#16422C]">
                      {formatVnd(grandTotal)}
                    </span>
                    {addOnsTotal === 0 && effectivePrice !== listing.basePrice * durationSlots && (
                      <span className="tabular-nums text-xs text-neutral-400 line-through">
                        {formatVnd(listing.basePrice * durationSlots)}
                      </span>
                    )}
                  </div>
                </div>

                <div className="text-right">
                  <span className="inline-block rounded-full bg-white px-2.5 py-0.5 tabular-nums text-[10.5px] font-semibold text-[#204E18] border border-[#16422C]/20">
                    {quoteLoading ? 'Đang tính giá…' : `Khóa giá ${countdownLabel}`}
                  </span>
                  <div className="mt-1 tabular-nums text-[11.5px] text-neutral-600">
                    Cọc {listing.depositPercent}%:{' '}
                    <strong className="text-[#0F172A]">{formatVnd(depositAmount)}</strong>
                  </div>
                </div>
              </div>

              <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 border-t border-[#16422C]/15 pt-2 text-[11px]">
                <span className="font-medium text-[#16422C]">
                  Vị trí sân:{' '}
                  <strong>
                    {courtPicker.selection
                      ? courtPicker.selection.label
                      : 'Tự động chọn sân trống tốt nhất'}
                  </strong>
                </span>
                {addOnsTotal > 0 && (
                  <span className="tabular-nums text-neutral-600">
                    Dịch vụ +{formatVnd(addOnsTotal)}
                  </span>
                )}
              </div>
            </div>

            {/* PROFESSIONAL COMPACT FILTER BAR (Date Horizon + Multi-Hour Duration) */}
            <div className="mt-4 rounded-2xl border border-neutral-200/90 bg-[#F8FAFC] p-3 space-y-2.5">
              {/* Row 1: Calendar Date Picker Header & Main Trigger */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1 text-[11px] font-bold uppercase tracking-wider text-neutral-600">
                  <Calendar className="h-3 w-3 text-[#16422C]" />
                  Ngày chơi
                </span>
                <span className="text-[10.5px] font-medium text-neutral-500">
                  {allowNextMonth
                    ? `Mở đặt trên lịch tới ${formatShortVnDate(maxDateIso)}`
                    : `Mở đặt trước ${maxAdvanceDays} ngày (tới ${formatShortVnDate(maxDateIso)})`}
                </span>
              </div>

              {/* Interactive Date Stepper + Full Calendar Toggle */}
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  aria-label="Ngày trước"
                  disabled={selectedDateIso <= todayIso}
                  onClick={() => selectDateSafely(addDaysIso(selectedDateIso, -1))}
                  className="inline-flex h-10 w-9 shrink-0 cursor-pointer items-center justify-center rounded-xl border border-neutral-200 bg-white text-[#0F172A] transition hover:border-[#16422C]/50 hover:text-[#16422C] disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setCalendarMonth(parseIsoYearMonth(selectedDateIso));
                    setCalendarOpen((prev) => !prev);
                  }}
                  aria-expanded={calendarOpen}
                  className={`flex h-10 flex-1 cursor-pointer items-center justify-between gap-2 rounded-xl border px-3 text-left transition ${
                    calendarOpen
                      ? 'border-[#16422C] bg-white ring-2 ring-[#16422C]/15'
                      : 'border-neutral-200 bg-white hover:border-[#16422C]/60'
                  }`}
                >
                  <div className="flex min-w-0 items-center gap-2">
                    <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-[#E7F7D4] text-[#16422C]">
                      <Calendar className="h-3.5 w-3.5" />
                    </span>
                    <span className="truncate text-xs font-bold tabular-nums text-[#0F172A]">
                      {selectedDateDisplay.weekdayDate}
                    </span>
                    {selectedDateDisplay.relativeBadge && (
                      <span
                        className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold ${
                          selectedDateIso === todayIso
                            ? 'bg-[#16422C] text-white'
                            : 'bg-[#F1F5F9] text-[#16422C]'
                        }`}
                      >
                        {selectedDateDisplay.relativeBadge}
                      </span>
                    )}
                  </div>
                  <span className="inline-flex shrink-0 items-center gap-1 text-[11px] font-semibold text-[#16422C]">
                    <span className="hidden sm:inline">{calendarOpen ? 'Thu gọn' : 'Chọn lịch'}</span>
                    <ChevronDown
                      className={`h-3.5 w-3.5 transition-transform duration-200 ${
                        calendarOpen ? 'rotate-180' : ''
                      }`}
                    />
                  </span>
                </button>

                <button
                  type="button"
                  aria-label="Ngày tiếp theo"
                  disabled={selectedDateIso >= maxDateIso}
                  onClick={() => selectDateSafely(addDaysIso(selectedDateIso, 1))}
                  className="inline-flex h-10 w-9 shrink-0 cursor-pointer items-center justify-center rounded-xl border border-neutral-200 bg-white text-[#0F172A] transition hover:border-[#16422C]/50 hover:text-[#16422C] disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>

              {/* Expandable Full Monthly Vietnamese Calendar Grid */}
              {calendarOpen && (
                <div className="rounded-xl border border-[#16422C]/20 bg-white p-3 shadow-sm space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        aria-label="Tháng trước"
                        disabled={!canPrevMonth}
                        onClick={() => shiftCalendarMonth(-1)}
                        className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg border border-neutral-200 text-neutral-700 hover:bg-neutral-50 disabled:cursor-not-allowed disabled:opacity-35"
                      >
                        <ChevronLeft className="h-3.5 w-3.5" />
                      </button>
                      <span className="min-w-[112px] text-center text-xs font-bold text-[#0F172A]">
                        Tháng {String(calendarMonth.month).padStart(2, '0')} / {calendarMonth.year}
                      </span>
                      <button
                        type="button"
                        aria-label="Tháng sau"
                        disabled={!canNextMonth}
                        onClick={() => shiftCalendarMonth(1)}
                        className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg border border-neutral-200 text-neutral-700 hover:bg-neutral-50 disabled:cursor-not-allowed disabled:opacity-35"
                      >
                        <ChevronRight className="h-3.5 w-3.5" />
                      </button>
                    </div>
                    {selectedDateIso !== todayIso && (
                      <button
                        type="button"
                        onClick={() => selectDateSafely(todayIso, true)}
                        className="cursor-pointer rounded-full bg-[#F4F8F4] px-2.5 py-1 text-[10.5px] font-bold text-[#16422C] hover:bg-[#E7F7D4]"
                      >
                        Về hôm nay ({formatShortVnDate(todayIso)})
                      </button>
                    )}
                  </div>

                  <div className="grid grid-cols-7 gap-1 text-center text-[10px] font-bold uppercase tracking-wider text-neutral-400">
                    {['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'].map((dow, idx) => (
                      <div key={dow} className={idx >= 5 ? 'text-[#16422C]/80' : undefined}>
                        {dow}
                      </div>
                    ))}
                  </div>

                  <div className="grid grid-cols-7 gap-1">
                    {calendarCells.map((cell) => {
                      if (!cell.inMonth) {
                        return (
                          <div
                            key={cell.iso}
                            className="flex h-8 items-center justify-center text-[11px] tabular-nums text-neutral-200"
                          >
                            {cell.day}
                          </div>
                        );
                      }
                      const outOfRange = cell.iso < todayIso || cell.iso > maxDateIso;
                      const isSelected = cell.iso === selectedDateIso;
                      const isToday = cell.iso === todayIso;
                      return (
                        <button
                          key={cell.iso}
                          type="button"
                          disabled={outOfRange}
                          onClick={() => selectDateSafely(cell.iso, true)}
                          title={
                            outOfRange
                              ? `Chủ sân chỉ mở đặt từ ${formatShortVnDate(todayIso)} đến ${formatShortVnDate(maxDateIso)}`
                              : `Chọn ngày ${formatShortVnDate(cell.iso)}`
                          }
                          className={`relative flex h-8 cursor-pointer items-center justify-center rounded-lg text-[11.5px] tabular-nums transition ${
                            isSelected
                              ? 'bg-[#16422C] font-bold text-white shadow-2xs'
                              : outOfRange
                                ? 'cursor-not-allowed bg-neutral-50/60 text-neutral-300'
                                : isToday
                                  ? 'border border-[#16422C]/50 bg-[#F4F8F4] font-bold text-[#16422C] hover:bg-[#E7F7D4]'
                                  : cell.isWeekend
                                    ? 'bg-neutral-50/80 font-semibold text-[#0F172A] hover:bg-[#E7F7D4]/70 hover:text-[#16422C]'
                                    : 'bg-white font-medium text-[#0F172A] hover:bg-[#E7F7D4]/70 hover:text-[#16422C]'
                          }`}
                        >
                          {cell.day}
                          {isToday && !isSelected && (
                            <span className="absolute bottom-0.5 h-1 w-1 rounded-full bg-[#16422C]" />
                          )}
                        </button>
                      );
                    })}
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-neutral-100 pt-2 text-[10px] text-neutral-500">
                    <span>
                      Khả dụng: <strong className="text-[#16422C]">{formatShortVnDate(todayIso)}</strong> –{' '}
                      <strong className="text-[#16422C]">{formatShortVnDate(maxDateIso)}</strong>
                    </span>
                    <button
                      type="button"
                      onClick={() => setCalendarOpen(false)}
                      className="cursor-pointer font-semibold text-neutral-600 hover:text-[#0F172A]"
                    >
                      Đóng lịch
                    </button>
                  </div>
                </div>
              )}

              {/* Row 2: Multi-Hour Continuous Duration Option Pills (e.g., 1h..3h or 1h..5h) */}
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-neutral-200/80 pt-2">
                <span className="inline-flex items-center gap-1 text-[11px] font-bold uppercase tracking-wider text-neutral-600">
                  <Clock3 className="h-3 w-3 text-[#16422C]" />
                  Số giờ thuê
                </span>
                <div className="flex flex-wrap items-center gap-1">
                  {Array.from({ length: maxDurationHours }, (_, idx) => idx + 1).map((hrs) => {
                    const active = durationSlots === hrs;
                    const label =
                      listing.slotMinutes === 60
                        ? `${hrs}h`
                        : `${Math.round(((hrs * listing.slotMinutes) / 60) * 10) / 10}h`;
                    return (
                      <button
                        key={hrs}
                        type="button"
                        onClick={() => setDurationSlots(hrs)}
                        className={`min-w-[38px] cursor-pointer rounded-lg border px-2 py-1 text-[11px] font-bold tabular-nums transition ${
                          active
                            ? 'border-[#16422C] bg-[#16422C] text-white shadow-2xs'
                            : 'border-neutral-200 bg-white text-neutral-700 hover:border-[#16422C]/50 hover:text-[#16422C]'
                        }`}
                      >
                        {label}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Concise Chronological Slot Picker (Filtered by Chosen Day & Consecutive Duration) */}
            <div className="mt-3.5">
              <div className="mb-2 flex items-center justify-between text-xs font-semibold text-[#0F172A]">
                <span>
                  {selectedDateIso === todayIso
                    ? `Ca sắp tới hôm nay (${durationBadgeLabel}/lượt):`
                    : `Khung giờ ngày ${formatShortVnDate(selectedDateIso)} (${durationBadgeLabel}/lượt):`}
                </span>
                <span className="text-[10.5px] font-normal text-neutral-500">
                  {displayedSlots.length} khung giờ
                </span>
              </div>

              {slotsError && (
                <div className="mb-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] text-amber-900">
                  {slotsError}
                </div>
              )}

              {slotsLoading ? (
                <div className="grid grid-cols-2 gap-2">
                  {[1, 2, 3, 4].map((k) => (
                    <div key={k} className="h-16 animate-pulse rounded-2xl bg-neutral-100" />
                  ))}
                </div>
              ) : displayedSlots.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-neutral-300 bg-[#F8FAFC] p-4 text-center text-xs text-neutral-600 space-y-2">
                  <p>
                    {selectedDateIso === todayIso
                      ? `Hôm nay không còn chuỗi ${durationBadgeLabel} liên tiếp nào trước giờ đóng cửa.`
                      : `Ngày ${formatShortVnDate(selectedDateIso)} chưa có khung ${durationBadgeLabel} liên tiếp phù hợp.`}
                  </p>
                  {selectedDateIso === todayIso && maxAdvanceDays >= 1 && (
                    <button
                      type="button"
                      onClick={() => selectDateSafely(tomorrowIso)}
                      className="cursor-pointer rounded-full bg-[#16422C] px-3.5 py-1.5 text-[11px] font-bold text-white hover:bg-[#0F172A]"
                    >
                      Xem ca trống Ngày mai ({formatShortVnDate(tomorrowIso)}) →
                    </button>
                  )}
                </div>
              ) : (
                <div className="grid max-h-[268px] grid-cols-1 gap-2 overflow-y-auto pr-1 sm:grid-cols-2">
                  {displayedSlots.map((slot) => {
                    const soldOut = slot.availableCourts <= 0;
                    const selected =
                      !soldOut &&
                      activeListingMatches(activeQuote, listing) &&
                      activeSlotStart === slot.slotStart &&
                      (activeQuote?.durationSlots ?? 1) === durationSlots;
                    const periodLabel = slot.timePeriod ? PERIOD_LABELS[slot.timePeriod] : 'Khung giờ';
                    return (
                      <button
                        key={slot.slotStart}
                        type="button"
                        disabled={soldOut}
                        onClick={() => onSelectSlot(listing, slot.slotStart, durationSlots)}
                        className={`rounded-2xl border p-3 text-left transition-all ${
                          soldOut
                            ? 'cursor-not-allowed border-neutral-200 bg-neutral-100 text-neutral-400 opacity-75'
                            : selected
                              ? 'cursor-pointer border-[#16422C] bg-[#16422C] text-white shadow-md'
                              : 'cursor-pointer border-neutral-200 bg-white text-[#0F172A] hover:border-[#16422C]'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1.5">
                          <span className="tabular-nums text-xs font-bold">
                            {formatCompactTimeWindow(slot.slotStart, slot.slotEnd)}
                          </span>
                          <span
                            className={`rounded-full px-1.5 py-0.5 text-[9.5px] font-semibold ${
                              soldOut
                                ? 'bg-rose-100 text-rose-700'
                                : selected
                                  ? 'bg-[#E7F7D4] text-[#204E18]'
                                  : slot.demandTag === 'PRIME_SURGE'
                                    ? 'bg-amber-50 text-amber-800'
                                    : 'bg-[#F3F4F6] text-neutral-600'
                            }`}
                          >
                            {soldOut
                              ? durationSlots > 1
                                ? `Kín ${durationBadgeLabel}`
                                : 'Hết sân'
                              : durationSlots > 1
                                ? `${durationBadgeLabel} liền`
                                : periodLabel}
                          </span>
                        </div>

                        <div className="mt-1.5 flex items-baseline justify-between">
                          <span
                            className={`text-[10.5px] ${
                              selected ? 'text-white/85' : 'text-neutral-500'
                            }`}
                          >
                            {soldOut
                              ? 'Không đủ sân liên tục'
                              : `Còn ${slot.availableCourts}/${slot.totalCapacity} sân`}
                          </span>
                          <span
                            className={`tabular-nums text-xs font-bold ${
                              soldOut
                                ? 'text-neutral-400'
                                : selected
                                  ? 'text-[#E7F7D4]'
                                  : 'text-[#0F172A]'
                            }`}
                          >
                            {formatVnd(slot.currentDynamicPrice)}
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* Right Bottom-Anchored Escrow Summary + Immediate CTA */}
          <div className="mt-auto space-y-3 rounded-2xl border border-neutral-200/85 bg-[#F8FAFC] p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#0F172A]">
                <ShieldCheck className="h-3.5 w-3.5 text-[#16422C]" />
                Bảo đảm ký quỹ
              </span>
              <span className="rounded-full bg-[#E7F7D4] px-2.5 py-0.5 text-[10px] font-semibold text-[#16422C]">
                Hoàn 100% cọc khi hủy ≥ 11h
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2 text-xs">
              <div className="rounded-xl border border-neutral-200/75 bg-white px-2.5 py-2">
                <div className="text-[10px] text-neutral-500">Khung giờ chọn ({durationBadgeLabel})</div>
                <div className="mt-0.5 truncate font-semibold tabular-nums text-[#0F172A]">
                  {selectedSlotObj
                    ? `${formatShortVnDate(selectedDateIso)} · ${formatCompactTimeWindow(selectedSlotObj.slotStart, selectedSlotObj.slotEnd)}`
                    : 'Chọn ca bên trên'}
                </div>
              </div>

              <div className="rounded-xl border border-neutral-200/75 bg-white px-2.5 py-2">
                <div className="text-[10px] text-neutral-500">Trả thêm tại sân</div>
                <div className="mt-0.5 truncate font-semibold tabular-nums text-[#0F172A]">
                  {formatVnd(Math.max(0, grandTotal - depositAmount))}
                </div>
              </div>
            </div>

            {!isAuthenticated && hasAnyAvailable && (
              <div className="flex items-start gap-2 rounded-xl border border-amber-200/90 bg-amber-50/75 px-3 py-2 text-[11px] text-amber-950">
                <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                <span>Đăng nhập tài khoản để giữ sân &amp; thanh toán ký quỹ.</span>
              </div>
            )}

            <div className="flex flex-col gap-2">
              <ActionButton
                variant="forest"
                size="lg"
                arrow="right"
                disabled={!hasAnyAvailable || !selectedSlotObj}
                onClick={onProceedToHold}
                className="w-full"
              >
                {hasAnyAvailable && selectedSlotObj
                  ? !isAuthenticated
                    ? `Đăng nhập để Đặt ${durationBadgeLabel} (${formatVnd(grandTotal)})`
                    : addOnsTotal > 0
                      ? `Giữ sân ${durationBadgeLabel} & Cọc ${formatVnd(depositAmount)} (Tổng ${formatVnd(grandTotal)})`
                      : `Giữ sân ${durationBadgeLabel} & Đặt cọc ${formatVnd(depositAmount)}`
                  : `Chưa có sân trống ${durationBadgeLabel} ở ngày này`}
              </ActionButton>
              <ActionButton variant="outline" size="md" onClick={() => onOpenVenueChat(listing)} className="w-full">
                Chat hỏi bên cho thuê
              </ActionButton>
            </div>
          </div>
        </div>

        {/* FULL-WIDTH 12-COL PIPELINE STRIP */}
        <div className="space-y-4 border-t border-neutral-100 pt-5 lg:col-span-12">
          <div className="rounded-2xl border border-neutral-200/80 bg-[#F8F9FA] p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[11px] font-bold uppercase tracking-wider text-neutral-500">
                Tiến trình giao dịch qua sàn ArenaPulse
              </span>
              <span className="text-[11px] font-medium text-neutral-500">
                Ký quỹ an toàn • Khóa cứng sân vật lý suốt trọn thời lượng đã chọn
              </span>
            </div>
            <div className="mt-3 grid grid-cols-2 gap-2.5 sm:grid-cols-4 text-xs">
              {[
                {
                  step: '01',
                  label: 'Chọn ca, số giờ & vị trí sân',
                  desc: 'Sơ đồ bên trái lọc theo số giờ thực tế',
                  active: true,
                },
                {
                  step: '02',
                  label: 'Khóa giá động 10 phút',
                  desc: 'Giữ nguyên tổng đơn giá đang chọn',
                  active: Boolean(activeQuote && activeListingMatches(activeQuote, listing)),
                },
                {
                  step: '03',
                  label: `Đặt cọc ký quỹ ${listing.depositPercent}%`,
                  desc: 'Sàn bảo vệ tiền cọc 2 chiều',
                  active: false,
                },
                {
                  step: '04',
                  label: listing.checkinMode === 'QR_STAFF' ? 'Vé QR vào sân' : 'Mã PIN 6 số nhận sân',
                  desc: 'Xác thực 1 chạm tại quầy',
                  active: false,
                },
              ].map((st) => (
                <div
                  key={st.step}
                  className={`rounded-xl border px-3.5 py-2.5 transition ${
                    st.active
                      ? 'border-[#16422C]/30 bg-white shadow-2xs'
                      : 'border-neutral-200/70 bg-white/65'
                  }`}
                >
                  <div
                    className={`tabular-nums text-[10px] font-bold uppercase tracking-wider ${
                      st.active ? 'text-[#16422C]' : 'text-neutral-400'
                    }`}
                  >
                    Bước {st.step}
                  </div>
                  <div
                    className={`mt-0.5 font-semibold ${
                      st.active ? 'text-[#0F172A]' : 'text-neutral-600'
                    }`}
                  >
                    {st.label}
                  </div>
                  <div className="mt-0.5 text-[10.5px] text-neutral-500">{st.desc}</div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* ===================================================================== */}
      {/* LESSOR-CONFIGURED ADD-ON SERVICES & QUANTITY CALCULATOR               */}
      {/* ===================================================================== */}
      {availableServices.length > 0 ? (
      <ScrollReveal
        delay={0.03}
        className="rounded-[28px] border border-neutral-200/90 bg-white p-5 sm:p-7 shadow-xs space-y-5"
      >
        <div id="court-addon-services" className="scroll-mt-24 flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between border-b border-neutral-100 pb-5">
          <div>
            <div className="inline-flex flex-wrap items-center gap-2 text-[11px] font-bold uppercase tracking-[0.12em] text-[#16422C]">
              <span>Dịch vụ &amp; Sản phẩm Đi kèm do Chủ sân Cung cấp</span>
              {(activeRole === 'MANAGER' || activeRole === 'ADMIN') &&
                onOpenManageServicesInternal && (
                  <button
                    type="button"
                    onClick={onOpenManageServicesInternal}
                    className="inline-flex items-center gap-1 rounded-full border border-[#16422C]/30 bg-[#F4F8F4] px-2.5 py-0.5 text-[10px] font-bold normal-case tracking-normal text-[#16422C] hover:bg-[#16422C] hover:text-[#E7F7D4]"
                  >
                    <Settings className="h-3 w-3" />
                    Chỉnh sửa danh mục trong Nội bộ →
                  </button>
                )}
            </div>
            <h3 className="mt-1 text-lg sm:text-xl font-bold tracking-[-0.015em] text-[#0F172A]">
              Chọn thêm Nước uống, Dụng cụ &amp; Hỗ trợ tại cơ sở này
            </h3>
            <p className="mt-1 text-xs text-neutral-500">
              Danh mục dưới đây do <strong>{provider?.providerName ?? listing.venueName}</strong> trực tiếp mở bán cho cụm sân này — chuẩn bị sẵn trước giờ nhận ca và cộng vào tổng hóa đơn.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {(['ALL', 'DRINKS', 'EQUIPMENT', 'SUPPORT', 'FACILITY'] as const).map((cat) => {
              const countInCat =
                cat === 'ALL'
                  ? availableServices.length
                  : availableServices.filter((s) => s.category === cat).length;
              if (cat !== 'ALL' && countInCat === 0) return null;
              const active = serviceCatFilter === cat;
              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() => {
                    setServiceCatFilter(cat);
                    servicesTrackRef.current?.scrollTo({ left: 0, behavior: 'smooth' });
                  }}
                  className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition-all ${
                    active
                      ? 'bg-[#16422C] text-[#E7F7D4] shadow-2xs'
                      : 'border border-neutral-200 bg-[#F8F9FA] text-neutral-600 hover:border-[#16422C]/40 hover:text-[#0F172A]'
                  }`}
                >
                  {COURT_SERVICE_CATEGORY_LABELS[cat]}
                </button>
              );
            })}

            {/* Horizontal Carousel Controls */}
            <div className="hidden sm:inline-flex items-center gap-1.5 pl-2 ml-1 border-l border-neutral-200">
              <button
                type="button"
                aria-label="Cuộn dịch vụ sang trái"
                onClick={() => scrollServicesBy(-340)}
                className="flex h-8 w-8 items-center justify-center rounded-full border border-neutral-200 bg-white text-sm font-semibold text-[#0F172A] shadow-2xs hover:border-[#16422C] hover:text-[#16422C] transition-colors"
              >
                ←
              </button>
              <button
                type="button"
                aria-label="Cuộn dịch vụ sang phải"
                onClick={() => scrollServicesBy(340)}
                className="flex h-8 w-8 items-center justify-center rounded-full border border-neutral-200 bg-white text-sm font-semibold text-[#0F172A] shadow-2xs hover:border-[#16422C] hover:text-[#16422C] transition-colors"
              >
                →
              </button>
            </div>
          </div>
        </div>

        {/* Horizontal Snap-Scrolling Product Carousel with Real Product Photography */}
        <div className="relative">
          <div
            ref={servicesTrackRef}
            className="no-scrollbar flex gap-4 overflow-x-auto pb-2 pt-1 snap-x snap-mandatory scroll-smooth"
          >
            {filteredServices.map((srv) => {
              const qty = effectiveServiceQty[srv.id] ?? 0;
              const isSelected = qty > 0;
              const lineSubtotal = qty * srv.unitPrice;
              return (
                <div
                  key={srv.id}
                  className={`group snap-start shrink-0 w-[268px] sm:w-[292px] flex flex-col justify-between overflow-hidden rounded-[22px] border transition-all duration-300 ${
                    isSelected
                      ? 'border-[#16422C] bg-[#F4F8F4]/70 shadow-[0_14px_32px_rgba(22,66,44,0.12)] ring-1 ring-[#16422C]/20'
                      : 'border-neutral-200/90 bg-white hover:border-[#16422C]/45 hover:shadow-[0_12px_28px_rgba(15,23,42,0.07)]'
                  }`}
                >
                  <div>
                    {/* Product Photography Header */}
                    <div className="relative aspect-[16/10] w-full overflow-hidden bg-[#F2F4F3]">
                      <img
                        src={srv.imageUrl}
                        alt={srv.name}
                        loading="lazy"
                        decoding="async"
                        className="h-full w-full object-cover transition-transform duration-500 ease-out group-hover:scale-105"
                      />
                      <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/35 via-transparent to-transparent" />

                      <div className="absolute left-2.5 top-2.5 flex items-center gap-1.5">
                        <span className="rounded-full bg-white/92 px-2.5 py-0.5 text-[10px] font-semibold text-[#0F172A] backdrop-blur-xs shadow-2xs">
                          {COURT_SERVICE_CATEGORY_LABELS[srv.category]}
                        </span>
                      </div>

                      {srv.popular && (
                        <span className="absolute right-2.5 top-2.5 rounded-full bg-[#16422C] px-2.5 py-0.5 text-[10px] font-bold text-[#E7F7D4] shadow-xs">
                          Phổ biến
                        </span>
                      )}

                      {isSelected && (
                        <span className="absolute bottom-2.5 right-2.5 rounded-full bg-[#E7F7D4] px-2.5 py-0.5 tabular-nums text-[10.5px] font-extrabold text-[#0B2217] shadow-xs">
                          Đã chọn ×{qty}
                        </span>
                      )}
                    </div>

                    {/* Product Title & Description */}
                    <div className="p-4 pb-3">
                      <h4 className="line-clamp-2 min-h-[38px] text-[13.5px] font-semibold leading-snug text-[#0F172A]">
                        {srv.name}
                      </h4>
                      <p className="mt-1 line-clamp-2 min-h-[34px] text-[11.5px] leading-relaxed text-neutral-500">
                        {srv.description}
                      </p>
                    </div>
                  </div>

                  {/* Price & Quantity Stepper Footer */}
                  <div className="flex items-center justify-between gap-2.5 border-t border-neutral-100 px-4 py-3 bg-[#FAFAFA]/70">
                    <div className="min-w-0">
                      <div className="tabular-nums text-[14.5px] font-bold text-[#16422C]">
                        {formatVnd(srv.unitPrice)}
                        <span className="text-[11px] font-normal text-neutral-400">
                          /{srv.unitLabel}
                        </span>
                      </div>
                      {isSelected ? (
                        <div className="tabular-nums text-[11px] font-semibold text-[#0E4F7E]">
                          = {formatVnd(lineSubtotal)}
                        </div>
                      ) : (
                        <div className="text-[10.5px] text-neutral-400">
                          Tối đa {srv.maxQty} {srv.unitLabel}
                        </div>
                      )}
                    </div>

                    {isSelected ? (
                      <div className="inline-flex items-center gap-1 rounded-full border border-[#16422C]/30 bg-white p-0.5 shadow-2xs shrink-0">
                        <button
                          type="button"
                          aria-label={`Giảm số lượng ${srv.name}`}
                          onClick={() => updateServiceQty(srv.id, qty - 1)}
                          className="flex h-7 w-7 items-center justify-center rounded-full bg-neutral-100 text-sm font-bold text-[#0F172A] hover:bg-neutral-200"
                        >
                          −
                        </button>
                        <span className="min-w-[22px] text-center tabular-nums text-xs font-bold text-[#16422C]">
                          {qty}
                        </span>
                        <button
                          type="button"
                          aria-label={`Tăng số lượng ${srv.name}`}
                          disabled={qty >= srv.maxQty}
                          onClick={() => updateServiceQty(srv.id, Math.min(srv.maxQty, qty + 1))}
                          className="flex h-7 w-7 items-center justify-center rounded-full bg-[#16422C] text-sm font-bold text-[#E7F7D4] hover:bg-[#0F172A] disabled:opacity-40"
                        >
                          +
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => updateServiceQty(srv.id, 1)}
                        className="shrink-0 rounded-full border border-[#16422C] bg-white px-3.5 py-1.5 text-xs font-semibold text-[#16422C] hover:bg-[#16422C] hover:text-[#E7F7D4] transition-colors"
                      >
                        + Thêm
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
          <div className="mt-1 flex items-center justify-between text-[11px] text-neutral-400 px-1">
            <span>Vuốt ngang hoặc bấm ← / → để xem đầy đủ {filteredServices.length} sản phẩm dịch vụ</span>
            <span className="hidden sm:inline tabular-nums font-medium text-neutral-500">
              {totalSelectedServiceCount > 0
                ? `Đang chọn ${totalSelectedServiceCount} sản phẩm`
                : 'Chưa chọn dịch vụ'}
            </span>
          </div>
        </div>

        {/* Live Total Bar (Court + Add-on Services) */}
        <div className="flex flex-col gap-4 rounded-2xl border border-[#16422C]/20 bg-[#F4F8F4] p-4 sm:p-5 lg:flex-row lg:items-center lg:justify-between">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2 text-xs text-neutral-600">
              <span>
                Giá thuê sân:{' '}
                <strong className="tabular-nums text-[#0F172A]">{formatVnd(effectivePrice)}</strong>
              </span>
              <span>+</span>
              <span>
                Dịch vụ đi kèm ({totalSelectedServiceCount} món):{' '}
                <strong className="tabular-nums text-[#16422C]">{formatVnd(addOnsTotal)}</strong>
              </span>
              {totalSelectedServiceCount > 0 && (
                <button
                  type="button"
                  onClick={clearAllSelectedServices}
                  className="ml-1 text-[11px] font-semibold text-rose-600 hover:underline"
                >
                  Xóa dịch vụ
                </button>
              )}
            </div>
            <div className="flex flex-wrap items-baseline gap-2">
              <span className="text-xs font-semibold uppercase tracking-wider text-neutral-500">
                Tổng cộng đơn sân + dịch vụ:
              </span>
              <span className="tabular-nums text-2xl font-bold text-[#16422C]">
                {formatVnd(grandTotal)}
              </span>
            </div>
          </div>

          <ActionButton
            variant="forest"
            size="md"
            arrow="right"
            disabled={!hasAnyAvailable}
            onClick={onProceedToHold}
            className="shrink-0"
          >
            {hasAnyAvailable
              ? isAuthenticated
                ? `Đặt sân & dịch vụ (${formatVnd(grandTotal)})`
                : `Đăng nhập để Đặt sân (${formatVnd(grandTotal)})`
              : 'Đã kín lịch hôm nay'}
          </ActionButton>
        </div>
      </ScrollReveal>
      ) : (activeRole === 'MANAGER' || activeRole === 'ADMIN') && onOpenManageServicesInternal ? (
        <ScrollReveal
          delay={0.03}
          className="flex flex-col gap-3 rounded-[24px] border border-dashed border-[#16422C]/35 bg-[#F4F8F4]/70 p-5 sm:flex-row sm:items-center sm:justify-between text-xs"
        >
          <div>
            <div className="font-bold text-[#16422C]">
              Cụm sân này chưa bật bán sản phẩm / dịch vụ đi kèm trực tuyến
            </div>
            <p className="mt-0.5 text-neutral-600">
              Là Chủ sân / Admin, bạn có thể thêm nước uống, bóng, vợt hoặc trọng tài riêng cho cụm
              sân này trong Hệ thống Nội bộ.
            </p>
          </div>
          <ActionButton
            variant="forest"
            size="sm"
            arrow="right"
            onClick={onOpenManageServicesInternal}
            className="shrink-0"
          >
            Thiết lập Nước &amp; Dịch vụ Sân
          </ActionButton>
        </ScrollReveal>
      ) : null}

      {/* ===================================================================== */}
      {/* SHOPEE-STYLE PROVIDER / LESSOR SHOP PROFILE CARD                      */}
      {/* ===================================================================== */}
      {provider && (
        <ScrollReveal
          delay={0.04}
          className="rounded-[26px] border border-neutral-200/90 bg-white p-5 sm:p-7 shadow-xs"
        >
          <div className="flex flex-col justify-between gap-5 lg:flex-row lg:items-center">
            <div className="flex items-center gap-4">
              <button
                type="button"
                onClick={() => onOpenLessorShop?.(provider.providerId)}
                className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-[#16422C] text-lg font-bold text-[#E7F7D4] hover:ring-2 hover:ring-[#16422C] hover:ring-offset-2 transition-all"
              >
                {provider.providerName.slice(0, 2).toUpperCase()}
              </button>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-neutral-400">
                    Bên cho thuê cung cấp địa điểm
                  </span>
                  <span className="rounded-full bg-[#E7F7D4] px-2.5 py-0.5 text-[10px] font-semibold text-[#204E18]">
                    Đã xác thực pháp lý
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => onOpenLessorShop?.(provider.providerId)}
                  className="mt-0.5 text-left text-lg font-semibold text-[#0F172A] hover:text-[#16422C] hover:underline"
                >
                  {provider.providerName}
                </button>
                <p className="text-xs text-neutral-500">
                  Cơ sở: {listing.venueName} • {provider.district}, {provider.city}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
              <ActionButton
                variant="outline"
                size="sm"
                onClick={() => onOpenVenueChat(listing)}
              >
                <MessageSquare className="mr-1.5 h-3.5 w-3.5" />
                Chat Ngay
              </ActionButton>
              <ActionButton
                variant="ink"
                size="sm"
                onClick={() =>
                  onOpenLessorShop
                    ? onOpenLessorShop(provider.providerId)
                    : onFilterByProvider(listing.venueName)
                }
              >
                Xem Gian Hàng →
              </ActionButton>
            </div>
          </div>
        </ScrollReveal>
      )}

      {/* ===================================================================== */}
      {/* TECHNICAL SPECS & FROZEN CANCELLATION COMMITMENT                      */}
      {/* ===================================================================== */}
      <ScrollReveal delay={0.08} className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="rounded-[26px] border border-neutral-200/90 bg-white p-6 lg:col-span-7 space-y-5">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <h3 className="text-base font-semibold text-[#0F172A]">
                Thông số kỹ thuật mặt sân &amp; Tiện ích đi kèm
              </h3>
              <p className="mt-0.5 text-[11.5px] text-neutral-500">
                Thông tin mô tả &amp; tiêu chuẩn vận hành do Chủ sân cập nhật trực tiếp cho cụm {listing.groupName}.
              </p>
            </div>
            <span className="inline-flex items-center gap-1 rounded-full bg-[#F4F8F4] px-2.5 py-1 text-[10.5px] font-semibold text-[#16422C]">
              <ShieldCheck className="h-3.5 w-3.5" />
              Chủ sân cung cấp
            </span>
          </div>

          {listing.description && (
            <div className="rounded-2xl border border-[#16422C]/15 bg-[#F8FBF9] p-4">
              <div className="mb-1 text-[10.5px] font-bold uppercase tracking-wider text-[#16422C]">
                Bài viết giới thiệu từ Chủ sân
              </div>
              <p className="whitespace-pre-line text-xs leading-relaxed text-[#0F172A]">
                {listing.description}
              </p>
            </div>
          )}

          <div className="space-y-2.5 text-xs">
            <div className="grid grid-cols-3 gap-2 border-b border-neutral-100 pb-2.5">
              <span className="text-neutral-500">Chất liệu mặt sân</span>
              <span className="col-span-2 font-medium text-[#0F172A]">
                {listing.specs?.surface || `Mặt sân tiêu chuẩn thi đấu ${listing.sportName}`}
              </span>
            </div>
            <div className="grid grid-cols-3 gap-2 border-b border-neutral-100 pb-2.5">
              <span className="text-neutral-500">Hệ thống chiếu sáng</span>
              <span className="col-span-2 font-medium text-[#0F172A]">
                {listing.specs?.lighting || 'Đèn LED chống chói tiêu chuẩn thể thao'}
              </span>
            </div>
            <div className="grid grid-cols-3 gap-2 border-b border-neutral-100 pb-2.5">
              <span className="text-neutral-500">Kích thước tiêu chuẩn</span>
              <span className="col-span-2 font-medium text-[#0F172A]">
                {listing.specs?.dimensions || `Kích thước tiêu chuẩn ${listing.sportName}`}
              </span>
            </div>
            {listing.specs?.roofType && (
              <div className="grid grid-cols-3 gap-2 border-b border-neutral-100 pb-2.5">
                <span className="text-neutral-500">Không gian &amp; Mái che</span>
                <span className="col-span-2 font-medium text-[#0F172A]">
                  {listing.specs.roofType}
                </span>
              </div>
            )}
          </div>

          {listing.specs?.highlights && listing.specs.highlights.length > 0 && (
            <div className="rounded-2xl border border-neutral-200/80 bg-[#F8FAFC] p-3.5">
              <div className="mb-2 text-[11px] font-bold uppercase tracking-wider text-[#0F172A]">
                Điểm nổi bật tại cơ sở
              </div>
              <ul className="space-y-1.5 text-xs text-[#0F172A]">
                {listing.specs.highlights.map((hl) => (
                  <li key={hl} className="flex items-start gap-2">
                    <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#16422C]" />
                    <span>{hl}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          <div>
            <div className="mb-2 text-xs font-semibold text-neutral-600">
              Tiện ích tại cơ sở cho thuê
            </div>
            <div className="flex flex-wrap gap-2">
              {(listing.specs?.amenities && listing.specs.amenities.length > 0
                ? listing.specs.amenities
                : [
                    'Bãi đỗ xe rộng rãi',
                    'Phòng thay đồ & Nhà vệ sinh',
                    listing.checkinMode === 'PIN_COUNTER'
                      ? 'Nhận sân bằng PIN 6 số'
                      : 'Check-in mã QR nhanh',
                  ]
              ).map((a) => (
                <span
                  key={a}
                  className="inline-flex items-center gap-1 rounded-full border border-neutral-200 bg-[#F8F9FA] px-3 py-1 text-[11px] font-medium text-[#0F172A]"
                >
                  <span className="text-[#16422C] font-bold">✓</span>
                  {a}
                </span>
              ))}
            </div>
          </div>

          {listing.specs?.venueRules && (
            <div className="rounded-2xl border border-amber-200/90 bg-amber-50/60 px-4 py-3 text-xs text-amber-950">
              <span className="font-bold">Lưu ý &amp; Nội quy sân: </span>
              <span>{listing.specs.venueRules}</span>
            </div>
          )}
        </div>

        <div className="rounded-[26px] border border-neutral-200/90 bg-[#F8F9FA] p-6 lg:col-span-5">
          <h3 className="text-base font-semibold text-[#0F172A]">
            Chính sách hoàn cọc &amp; Bảo vệ người thuê
          </h3>
          <p className="mt-1 text-xs text-neutral-500">
            Được chụp cứng vào đơn đặt sân — sàn trung gian ArenaPulse giám sát thực thi tự động.
          </p>
          <div className="mt-4 space-y-2.5 text-xs">
            <div className="flex justify-between rounded-xl bg-white px-3.5 py-2.5 border border-neutral-200/70">
              <span className="font-medium text-[#0F172A]">Hủy trước giờ chơi ≥ 11 giờ</span>
              <span className="font-semibold text-[#16422C]">Hoàn 100% cọc</span>
            </div>
            <div className="flex justify-between rounded-xl bg-white px-3.5 py-2.5 border border-neutral-200/70">
              <span className="font-medium text-[#0F172A]">Hủy từ 4 giờ đến dưới 11 giờ</span>
              <span className="font-semibold text-[#0E4F7E]">Hoàn 50% cọc</span>
            </div>
            <div className="flex justify-between rounded-xl bg-white px-3.5 py-2.5 border border-neutral-200/70">
              <span className="font-medium text-[#0F172A]">Sát giờ &lt; 4 giờ</span>
              <span className="font-semibold text-neutral-600">Khấu trừ cọc</span>
            </div>
            <div className="flex justify-between rounded-xl bg-[#E7F7D4] px-3.5 py-2.5 text-[#204E18]">
              <span className="font-semibold">Đối tác hủy sân / Mưa lớn</span>
              <span className="font-bold">Hoàn 100% tức thì</span>
            </div>
          </div>
        </div>
      </ScrollReveal>

      {/* ===================================================================== */}
      {/* SHOPEE-STYLE VERIFIED COURT PRODUCT REVIEWS                           */}
      {/* ===================================================================== */}
      <CourtShopeeReviewSection
        groupId={listing.groupId}
        groupName={listing.groupName}
        isAuthenticated={isAuthenticated}
        onRequireLogin={onProceedToHold}
      />
    </motion.div>
  );
};

function activeListingMatches(quote: PriceQuote | null, listing: PublishedListing): boolean {
  return Boolean(quote && quote.groupId === listing.groupId);
}

