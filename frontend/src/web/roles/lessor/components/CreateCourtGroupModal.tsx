import { CourtPlayProfileEditor } from './CourtPlayProfileEditor';
import '@shared/i18n/courtDiscovery';
import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AnimatePresence, motion } from 'framer-motion';
import { Check, KeyRound, MapPin, QrCode, Upload, Users, X } from 'lucide-react';
import type {
  BalancePaymentMode,
  CheckinVerificationMode,
  PublishedListing,
  SportTypeItem,
  VenueProviderInfo,
} from '@shared/types/marketplace';
import { formatVnd, marketplaceApi } from '@shared/api/marketplaceApi';
import { courtFormatLabel, formatsForSport } from '@shared/utils/courtDiscovery';
import { ActionButton, PillSelect } from '@shared/components/ui/FairwayControls';
import { InlineAlertBanner } from '@shared/components/ui/SystemToast';
import { describeSystemError } from '@shared/utils/systemMessages';
import { EXPO_EASE } from '@shared/components/ui/motionPrimitives';
import {
  buildDefaultCourtPostDraft,
  CourtPostSpecsEditor,
  draftToCourtSpecs,
  type CourtPostSpecsDraft,
} from './CourtPostSpecsEditor';

interface CreateCourtGroupModalProps {
  open: boolean;
  onClose: () => void;
  sports: SportTypeItem[];
  activeProvider: VenueProviderInfo;
  defaultVenueName: string;
  defaultAddress: string;
  presetCovers: { label: string; url: string }[];
  onCreateListing: (created: PublishedListing) => Promise<string | void>;
  onCreatedSuccess: (groupName: string) => void;
}

export const CreateCourtGroupModal: React.FC<CreateCourtGroupModalProps> = ({
  open,
  onClose,
  sports,
  activeProvider,
  defaultVenueName,
  defaultAddress,
  presetCovers,
  onCreateListing,
  onCreatedSuccess,
}) => {
  const { t, i18n } = useTranslation();
  const { t: dc } = useTranslation('courtDiscovery');
  const lang = i18n.resolvedLanguage || i18n.language || 'vi';
  const [createdCourt, setCreatedCourt] = useState<{id:string; sportCode:string}|null>(null);
  useEffect(()=>{if(!open)setCreatedCourt(null);},[open]);
  const [groupName, setGroupName] = useState('');
  const [sportCode, setSportCode] = useState(sports[0]?.code ?? 'PICKLEBALL');
  const [selectedFormatCodes, setSelectedFormatCodes] = useState<string[]>([]);
  const sportFormats = formatsForSport(sportCode);
  useEffect(() => {
    setSelectedFormatCodes([]);
  }, [sportCode]);
  const [venueName, setVenueName] = useState(defaultVenueName);
  const [address, setAddress] = useState(defaultAddress);
  const [capacity, setCapacity] = useState(4);
  const [durationMinutes, setDurationMinutes] = useState(60);
  const [basePrice, setBasePrice] = useState(220000);
  const [minPrice, setMinPrice] = useState(140000);
  const [maxPrice, setMaxPrice] = useState(360000);
  const [depositPct, setDepositPct] = useState(35);
  const [advanceHorizonPreset, setAdvanceHorizonPreset] = useState<'3D' | '7D' | '14D' | 'NEXT_MONTH'>('3D');
  const [maxDurationHours, setMaxDurationHours] = useState<number>(5);
  const [checkinMode, setCheckinMode] = useState<CheckinVerificationMode>('QR_STAFF');
  const [balancePaymentMode, setBalancePaymentMode] = useState<BalancePaymentMode>('AT_VENUE');
  const [postSpecsDraft, setPostSpecsDraft] = useState<CourtPostSpecsDraft>(() =>
    buildDefaultCourtPostDraft(sports[0]?.name ?? 'Pickleball', 4)
  );
  const [coverUrl, setCoverUrl] = useState(presetCovers[0]?.url ?? '/images/court-pickleball-dome.jpg');

  useEffect(() => {
    if (!open) return;
    setVenueName(defaultVenueName || activeProvider.providerName);
    setAddress(defaultAddress || `${activeProvider.district}, ${activeProvider.city}`);
  }, [open, defaultVenueName, defaultAddress, activeProvider]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  const safeMin = Math.max(50_000, minPrice);
  const safeMax = Math.max(safeMin + 20_000, maxPrice);
  const safeBase = Math.min(safeMax, Math.max(safeMin, basePrice));
  const safeDeposit = Math.min(100, Math.max(10, depositPct));
  const sampleDepositAmount = Math.round((safeBase * safeDeposit) / 100);
  const sampleAtVenueAmount = Math.max(0, safeBase - sampleDepositAmount);

  const handleUploadCover = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setCoverUrl(reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!groupName.trim() || !sports.length || submitting) return;
    const sportObj = sports.find((s) => s.code === sportCode) ?? sports[0];

    const created: PublishedListing = {
      groupId: `custom-group-${Date.now()}`,
      groupCode: `${sportCode}_${Date.now().toString(36).toUpperCase()}`,
      groupName: groupName.trim(),
      tenantId: activeProvider.providerId,
      venueName: venueName.trim() || activeProvider.providerName,
      venueAddress: address.trim(),
      city: activeProvider.city,
      district: activeProvider.district,
      sportCode: sportObj.code,
      sportName: sportObj.name,
      basePrice: safeBase,
      minPrice: safeMin,
      maxPrice: safeMax,
      depositPercent: safeDeposit,
      slotMinutes: durationMinutes,
      checkinMode,
      balancePaymentMode,
      imageUrl: coverUrl,
      galleryImages: [coverUrl],
      galleryCaptions: [t('lessorExtra.createCourtGroup.galleryCaption', { groupName: groupName.trim() })],
      architecturalBadge: t('lessorExtra.createCourtGroup.architecturalBadge'),
      rating: 0,
      reviewCount: 0,
      description: postSpecsDraft.description.trim() || undefined,
      provider: activeProvider,
      specs: draftToCourtSpecs(postSpecsDraft, checkinMode),
      addOnServices: [],
      published: false,
      upcomingSlots: [],
      totalUnits: capacity,
      allowNextMonthBooking: advanceHorizonPreset === 'NEXT_MONTH',
      maxAdvanceDays:
        advanceHorizonPreset === 'NEXT_MONTH'
          ? 45
          : advanceHorizonPreset === '14D'
            ? 14
            : advanceHorizonPreset === '7D'
              ? 7
              : 3,
      maxDurationHours,
    };

    setSubmitting(true);
    setError('');
    try {
      const createdId = await onCreateListing(created);
      let savedInline = false;
      if (typeof createdId === 'string' && /^[0-9a-f-]{36}$/i.test(createdId) && selectedFormatCodes.length > 0) {
        try {
          await marketplaceApi.saveCourtPlayProfile(createdId, selectedFormatCodes, 0);
          savedInline = true;
        } catch {
          savedInline = false;
        }
      }
      onCreatedSuccess(created.groupName);
      setGroupName('');
      setSelectedFormatCodes([]);
      if (typeof createdId === 'string' && /^[0-9a-f-]{36}$/i.test(createdId) && !savedInline) {
        setCreatedCourt({ id: createdId, sportCode: sportObj.code });
      } else {
        onClose();
      }
    } catch (err) {
      setError(describeSystemError(err, t('lessorExtra.createCourtGroup.createError')).message);
    } finally {
      setSubmitting(false);
    }
  };

  if (open && createdCourt) return <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs" role="dialog" aria-modal="true" aria-labelledby="created-court-profile-title"><div className="max-h-[90dvh] w-full max-w-2xl overflow-y-auto rounded-3xl bg-white p-5 sm:p-7"><h2 id="created-court-profile-title" className="text-xl font-bold text-[#16422C]">{dc('createStepTitle')}</h2><p className="mt-2 text-sm text-neutral-600">{dc('createStepHelp')}</p><div className="mt-5"><CourtPlayProfileEditor groupId={createdCourt.id} sportCode={createdCourt.sportCode}/></div><div className="mt-5 flex justify-end gap-2"><button type="button" onClick={onClose} className="rounded-xl border border-neutral-200 px-4 py-2 text-sm">{dc('later')}</button><button type="button" onClick={onClose} className="rounded-xl bg-[#16422C] px-4 py-2 text-sm font-semibold text-white">{dc('done')}</button></div></div></div>;

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={onClose}
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-3 sm:p-6 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-labelledby="create-court-modal-title"
        >
          <motion.form
            initial={{ opacity: 0, scale: 0.96, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 12 }}
            transition={{ duration: 0.22, ease: EXPO_EASE }}
            onClick={(e) => e.stopPropagation()}
            onSubmit={handleSubmit}
            aria-busy={submitting}
            className="flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden rounded-[28px] border border-neutral-200 bg-white shadow-[0_28px_80px_rgba(15,23,42,0.34)]"
          >
            {/* STICKY MODAL HEADER */}
            <div className="flex items-start justify-between gap-4 border-b border-neutral-100 bg-white px-6 py-4">
              <div>
                <span className="inline-flex items-center rounded-full bg-[#E7F7D4] px-2.5 py-0.5 text-[10.5px] font-bold uppercase tracking-wider text-[#16422C]">
                  {t('lessorExtra.createCourtGroup.badge')}
                </span>
                <h3 id="create-court-modal-title" className="mt-1 text-lg sm:text-xl font-bold text-[#0F172A]">
                  {t('lessorExtra.createCourtGroup.heading')}
                </h3>
                <p className="text-xs text-neutral-500">
                  {t('lessorExtra.createCourtGroup.venuePrefix')}{' '}
                  <span className="font-semibold text-[#0F172A]">{activeProvider.providerName}</span>
                </p>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label={t('lessorExtra.createCourtGroup.closeAria')}
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-neutral-200 text-neutral-500 transition hover:bg-neutral-100 hover:text-[#0F172A]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* SCROLLABLE BODY */}
            <div className="flex-1 overflow-y-auto px-6 py-5 space-y-6 text-xs">
              {error && (
                <InlineAlertBanner
                  kind="error"
                  message={error}
                  onDismiss={() => setError('')}
                />
              )}
              {/* SECTION 1: BASIC INFO & PHOTO */}
              <div className="space-y-4">
                <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#16422C]">
                  <span className="flex h-5 w-5 items-center justify-center rounded-full bg-[#16422C] text-[10px] text-white">
                    1
                  </span>
                  {t('lessorExtra.createCourtGroup.section1Title')}
                </div>

                <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-3">
                  <div className="sm:col-span-2">
                    <label className="mb-1 block font-semibold text-neutral-700">
                      {t('lessorExtra.createCourtGroup.groupNameLabel')}
                    </label>
                    <input
                      type="text"
                      required
                      autoFocus
                      value={groupName}
                      onChange={(e) => setGroupName(e.target.value)}
                      placeholder={t('lessorExtra.createCourtGroup.groupNamePlaceholder')}
                      className="w-full rounded-xl border border-neutral-200 bg-[#F8FAFC] px-3.5 py-2.5 text-[#0F172A] focus:border-[#16422C] focus:bg-white focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="mb-1 block font-semibold text-neutral-700">
                      {t('lessorExtra.createCourtGroup.sportLabel')}
                    </label>
                    <PillSelect
                      variant="soft"
                      ariaLabel={t('lessorExtra.createCourtGroup.sportAria')}
                      value={sportCode}
                      onChange={setSportCode}
                      options={sports.map((sp) => ({ value: sp.code, label: sp.name }))}
                    />
                  </div>

                  <div className="sm:col-span-2 rounded-2xl border border-[#DCE7E0] bg-[#F5F9F6] p-3.5 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 font-bold text-[#16422C]">
                        <Users className="h-3.5 w-3.5 shrink-0" />
                        {dc('createInlineTitle')}
                      </span>
                      {selectedFormatCodes.length > 0 && (() => {
                        const chosen = sportFormats.filter((f) => selectedFormatCodes.includes(f.code));
                        const counts = chosen.map((f) => f.simultaneousPlayers);
                        const minP = Math.min(...counts);
                        const maxP = Math.max(...counts);
                        const range = minP === maxP ? `${minP}` : `${minP}–${maxP}`;
                        return (
                          <span className="rounded-full bg-[#E7F7D4] px-2.5 py-0.5 text-[10.5px] font-semibold text-[#16422C]">
                            {dc('selectedFormatsSummary', {
                              count: chosen.length,
                              range: dc('playersOption', { count: range }),
                            })}
                          </span>
                        );
                      })()}
                    </div>
                    <p className="text-[11px] leading-relaxed text-neutral-600">
                      {dc('createInlineHelp', { sport: sports.find((s) => s.code === sportCode)?.name ?? sportCode })}
                    </p>
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      {sportFormats.map((f) => {
                        const active = selectedFormatCodes.includes(f.code);
                        return (
                          <label
                            key={f.code}
                            className={`flex cursor-pointer items-start justify-between gap-2 rounded-xl border p-2.5 transition-colors ${
                              active
                                ? 'border-[#16422C] bg-white ring-1 ring-[#16422C]'
                                : 'border-neutral-200 bg-white hover:border-neutral-300'
                            }`}
                          >
                            <span className="flex items-start gap-2 min-w-0">
                              <input
                                type="checkbox"
                                checked={active}
                                onChange={() =>
                                  setSelectedFormatCodes((prev) =>
                                    prev.includes(f.code) ? prev.filter((c) => c !== f.code) : [...prev, f.code]
                                  )
                                }
                                className="mt-0.5 h-4 w-4 shrink-0 accent-[#16422C]"
                              />
                              <span className="min-w-0">
                                <strong className="block text-[#0F172A]">{courtFormatLabel(f, lang)}</strong>
                                <span className="block text-[10.5px] text-neutral-500">
                                  {dc('sideAndTotal', {
                                    side: f.playersPerSide,
                                    total: f.simultaneousPlayers,
                                  })}
                                </span>
                              </span>
                            </span>
                            {active && (
                              <span className="inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-[#16422C] text-white">
                                <Check className="h-2.5 w-2.5" />
                              </span>
                            )}
                          </label>
                        );
                      })}
                    </div>
                    {selectedFormatCodes.length === 0 && (
                      <p className="text-[11px] text-amber-800">{dc('createInlineEmpty')}</p>
                    )}
                  </div>

                  <div>
                    <label className="mb-1 block font-semibold text-neutral-700">
                      {t('lessorExtra.createCourtGroup.venueNameLabel')}
                    </label>
                    <input
                      type="text"
                      value={venueName}
                      onChange={(e) => setVenueName(e.target.value)}
                      className="w-full rounded-xl border border-neutral-200 bg-[#F8FAFC] px-3.5 py-2.5 text-[#0F172A] focus:border-[#16422C] focus:bg-white focus:outline-none"
                    />
                  </div>

                  <div className="sm:col-span-2">
                    <label className="mb-1 block font-semibold text-neutral-700">
                      {t('lessorExtra.createCourtGroup.addressLabel')}
                    </label>
                    <div className="relative">
                      <MapPin className="pointer-events-none absolute left-3 top-3 h-3.5 w-3.5 text-neutral-400" />
                      <input
                        type="text"
                        required
                        value={address}
                        onChange={(e) => setAddress(e.target.value)}
                        className="w-full rounded-xl border border-neutral-200 bg-[#F8FAFC] pl-8 pr-3.5 py-2.5 text-[#0F172A] focus:border-[#16422C] focus:bg-white focus:outline-none"
                      />
                    </div>
                  </div>
                </div>

                {/* Compact Cover Photo Picker */}
                <div className="rounded-2xl border border-neutral-200/80 bg-[#F8FAFC] p-3.5 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold text-[#0F172A]">{t('lessorExtra.createCourtGroup.coverPhotoLabel')}</span>
                    <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-[#16422C]/30 bg-white px-3 py-1 text-[11px] font-bold text-[#16422C] hover:bg-[#E7F7D4]/50">
                      <Upload className="h-3 w-3" />
                      {t('lessorExtra.createCourtGroup.uploadCoverBtn')}
                      <input
                        type="file"
                        accept="image/*"
                        onChange={handleUploadCover}
                        className="hidden"
                      />
                    </label>
                  </div>
                  <div className="flex items-center gap-2.5 overflow-x-auto pb-1">
                    {presetCovers.map((c) => {
                      const selected = coverUrl === c.url;
                      return (
                        <button
                          key={c.url}
                          type="button"
                          onClick={() => setCoverUrl(c.url)}
                          title={c.label}
                          className={`relative h-14 w-24 shrink-0 overflow-hidden rounded-xl border-2 transition ${
                            selected ? 'border-[#16422C] ring-2 ring-[#16422C]/25' : 'border-transparent opacity-75 hover:opacity-100'
                          }`}
                        >
                          <img src={c.url} alt={c.label} className="h-full w-full object-cover" />
                          {selected && (
                            <span className="absolute right-1 top-1 flex h-4 w-4 items-center justify-center rounded-full bg-[#16422C] text-white">
                              <Check className="h-2.5 w-2.5" />
                            </span>
                          )}
                        </button>
                      );
                    })}
                    {!presetCovers.some((c) => c.url === coverUrl) && (
                      <div className="relative h-14 w-24 shrink-0 overflow-hidden rounded-xl border-2 border-[#16422C]">
                        <img src={coverUrl} alt={t('lessorExtra.createCourtGroup.uploadedCoverAlt')} className="h-full w-full object-cover" />
                        <span className="absolute bottom-0.5 left-1 rounded bg-black/70 px-1 text-[9px] text-white">
                          {t('lessorExtra.createCourtGroup.customCoverTag')}
                        </span>
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {/* SECTION 2: CAPACITY & PRICING */}
              <div className="space-y-4 border-t border-neutral-100 pt-5">
                <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#16422C]">
                  <span className="flex h-5 w-5 items-center justify-center rounded-full bg-[#16422C] text-[10px] text-white">
                    2
                  </span>
                  {t('lessorExtra.createCourtGroup.section2Title')}
                </div>

                <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-3">
                  <div className="col-span-2 sm:col-span-1">
                    <label className="mb-1 block font-semibold text-neutral-700">
                      {t('lessorExtra.createCourtGroup.capacityLabel')}
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={60}
                      value={capacity}
                      onChange={(e) => setCapacity(Math.min(60, Math.max(1, Number(e.target.value) || 1)))}
                      className="w-full rounded-xl border border-neutral-200 bg-[#F8FAFC] px-3 py-2.5 tabular-nums font-semibold text-[#0F172A]"
                    />
                    <p className="mt-1 text-[11px] text-neutral-500">{dc('physicalHint')}</p>
                    <div className="mt-1.5 flex flex-wrap gap-1">
                      {[1, 2, 4, 6, 10, 12].map((preset) => (
                        <button
                          key={preset}
                          type="button"
                          onClick={() => setCapacity(preset)}
                          className={`rounded-full px-2 py-0.5 text-[10.5px] font-semibold transition ${
                            capacity === preset
                              ? 'bg-[#16422C] text-white'
                              : 'border border-neutral-200 bg-[#F8FAFC] text-neutral-600 hover:bg-neutral-100'
                          }`}
                        >
                          {t('lessorExtra.createCourtGroup.capacityPreset', { count: preset })}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <label className="mb-1 block font-semibold text-neutral-700">
                      {t('lessorExtra.createCourtGroup.durationLabel')}
                    </label>
                    <PillSelect
                      variant="soft"
                      ariaLabel={t('lessorExtra.createCourtGroup.durationAria')}
                      value={String(durationMinutes)}
                      onChange={(v) => setDurationMinutes(Number(v))}
                      options={[
                        { value: '60', label: t('lessorExtra.createCourtGroup.durationOption', { minutes: 60 }) },
                        { value: '90', label: t('lessorExtra.createCourtGroup.durationOption', { minutes: 90 }) },
                        { value: '120', label: t('lessorExtra.createCourtGroup.durationOption', { minutes: 120 }) },
                      ]}
                    />
                  </div>

                  <div>
                    <label className="mb-1 block font-semibold text-neutral-700">
                      {t('lessorExtra.createCourtGroup.depositPctLabel')}
                    </label>
                    <input
                      type="number"
                      min={10}
                      max={100}
                      value={depositPct}
                      onChange={(e) => setDepositPct(Number(e.target.value) || 35)}
                      className="w-full rounded-xl border border-neutral-200 bg-[#F8FAFC] px-3 py-2.5 tabular-nums font-semibold text-[#0F172A]"
                    />
                  </div>

                  <div>
                    <label className="mb-1 block font-semibold text-neutral-700">
                      {t('lessorExtra.createCourtGroup.minPriceLabel')}
                    </label>
                    <input
                      type="number"
                      step={10000}
                      value={minPrice}
                      onChange={(e) => setMinPrice(Number(e.target.value) || 100000)}
                      className="w-full rounded-xl border border-neutral-200 bg-[#F8FAFC] px-3 py-2.5 tabular-nums font-semibold text-[#0F172A]"
                    />
                  </div>

                  <div>
                    <label className="mb-1 block font-semibold text-neutral-700">
                      {t('lessorExtra.createCourtGroup.basePriceLabel')}
                    </label>
                    <input
                      type="number"
                      step={10000}
                      value={basePrice}
                      onChange={(e) => setBasePrice(Number(e.target.value) || 200000)}
                      className="w-full rounded-xl border border-[#16422C]/40 bg-[#F4F8F4] px-3 py-2.5 tabular-nums font-bold text-[#16422C]"
                    />
                  </div>

                  <div>
                    <label className="mb-1 block font-semibold text-neutral-700">
                      {t('lessorExtra.createCourtGroup.maxPriceLabel')}
                    </label>
                    <input
                      type="number"
                      step={10000}
                      value={maxPrice}
                      onChange={(e) => setMaxPrice(Number(e.target.value) || 350000)}
                      className="w-full rounded-xl border border-neutral-200 bg-[#F8FAFC] px-3 py-2.5 tabular-nums font-semibold text-[#0F172A]"
                    />
                  </div>
                </div>

                {/* Booking Horizon & Max Continuous Duration (Lessor Controlled) */}
                <div className="grid grid-cols-1 gap-3.5 rounded-2xl border border-[#16422C]/20 bg-[#F8FBF9] p-4 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <label className="block font-bold text-[#16422C]">
                      {t('lessorExtra.createCourtGroup.horizonLabel')}
                    </label>
                    <p className="text-[11px] text-neutral-500">
                      {t('lessorExtra.createCourtGroup.horizonHint')}
                    </p>
                    <div className="grid grid-cols-2 gap-1.5 pt-1">
                      {(
                        [
                          { id: '3D', labelKey: 'lessorExtra.createCourtGroup.horizon3D' },
                          { id: '7D', labelKey: 'lessorExtra.createCourtGroup.horizon7D' },
                          { id: '14D', labelKey: 'lessorExtra.createCourtGroup.horizon14D' },
                          { id: 'NEXT_MONTH', labelKey: 'lessorExtra.createCourtGroup.horizonNextMonth' },
                        ] as const
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => setAdvanceHorizonPreset(opt.id)}
                          className={`cursor-pointer rounded-xl border px-2.5 py-2 text-left text-[11px] font-semibold transition ${
                            advanceHorizonPreset === opt.id
                              ? 'border-[#16422C] bg-[#16422C] text-white shadow-xs'
                              : 'border-neutral-200 bg-white text-neutral-700 hover:border-[#16422C]/40'
                          }`}
                        >
                          {t(opt.labelKey)}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <label className="block font-bold text-[#16422C]">
                      {t('lessorExtra.createCourtGroup.maxDurationLabel')}
                    </label>
                    <p className="text-[11px] text-neutral-500">
                      {t('lessorExtra.createCourtGroup.maxDurationHint')}
                    </p>
                    <div className="grid grid-cols-3 gap-1.5 pt-1">
                      {[3, 4, 5].map((hrs) => (
                        <button
                          key={hrs}
                          type="button"
                          onClick={() => setMaxDurationHours(hrs)}
                          className={`cursor-pointer rounded-xl border px-2.5 py-2 text-center text-[11.5px] font-bold transition ${
                            maxDurationHours === hrs
                              ? 'border-[#16422C] bg-[#16422C] text-white shadow-xs'
                              : 'border-neutral-200 bg-white text-neutral-700 hover:border-[#16422C]/40'
                          }`}
                        >
                          {t('lessorExtra.createCourtGroup.maxDurationOption', { hours: hrs })}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Live calculation summary */}
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[#16422C]/20 bg-[#F4F8F4]/70 px-4 py-2.5 text-[11.5px]">
                  <span className="text-neutral-600">
                    {t('lessorExtra.createCourtGroup.sampleSlotPrefix')}{' '}
                    <strong className="text-[#0F172A]">{formatVnd(safeBase)}</strong>:
                  </span>
                  <div className="flex flex-wrap items-center gap-3 font-semibold tabular-nums">
                    <span className="text-[#16422C]">
                      {t('lessorExtra.createCourtGroup.sampleDeposit', { pct: safeDeposit, amount: formatVnd(sampleDepositAmount) })}
                    </span>
                    <span className="text-neutral-300">•</span>
                    <span className="text-[#0E4F7E]">
                      {t('lessorExtra.createCourtGroup.sampleAtVenue', { amount: formatVnd(sampleAtVenueAmount) })}
                    </span>
                  </div>
                </div>

                {/* Post introduction, surface specs & amenities */}
                <div className="space-y-3 rounded-2xl border border-[#16422C]/20 bg-[#F8FBF9] p-4">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold uppercase tracking-wider text-[#16422C]">
                      {t('lessorExtra.createCourtGroup.postSpecsTitle')}
                    </span>
                    <span className="text-[10.5px] font-medium text-neutral-500">
                      {t('lessorExtra.createCourtGroup.postSpecsHint')}
                    </span>
                  </div>
                  <CourtPostSpecsEditor draft={postSpecsDraft} onChange={setPostSpecsDraft} />
                </div>
              </div>

              {/* SECTION 3: CHECK-IN METHOD */}
              <div className="space-y-3 border-t border-neutral-100 pt-5">
                <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#16422C]">
                  <span className="flex h-5 w-5 items-center justify-center rounded-full bg-[#16422C] text-[10px] text-white">
                    3
                  </span>
                  {t('lessorExtra.createCourtGroup.section3Title')}
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  {[
                    {
                      id: 'QR_STAFF' as const,
                      titleKey: 'lessorExtra.createCourtGroup.checkinQrTitle',
                      descKey: 'lessorExtra.createCourtGroup.checkinQrDesc',
                    },
                    {
                      id: 'PIN_COUNTER' as const,
                      titleKey: 'lessorExtra.createCourtGroup.checkinPinTitle',
                      descKey: 'lessorExtra.createCourtGroup.checkinPinDesc',
                    },
                    {
                      id: 'QR_AND_PIN' as const,
                      titleKey: 'lessorExtra.createCourtGroup.checkinBothTitle',
                      descKey: 'lessorExtra.createCourtGroup.checkinBothDesc',
                    },
                  ].map((opt) => {
                    const active = checkinMode === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setCheckinMode(opt.id)}
                        className={`rounded-2xl border p-3.5 text-left transition cursor-pointer ${
                          active
                            ? 'border-[#16422C] bg-[#E7F7D4]/55 ring-2 ring-[#16422C]/25'
                            : 'border-neutral-200 bg-[#F8FAFC] hover:border-neutral-300'
                        }`}
                      >
                        <div className="inline-flex items-center gap-1.5 text-xs font-bold text-[#0F172A]">
                          {opt.id === 'QR_STAFF' ? (
                            <QrCode className="h-3.5 w-3.5 text-[#16422C]" />
                          ) : opt.id === 'PIN_COUNTER' ? (
                            <KeyRound className="h-3.5 w-3.5 text-[#0E4F7E]" />
                          ) : (
                            <span className="inline-flex items-center gap-1 text-[#16422C]">
                              <QrCode className="h-3.5 w-3.5" />
                              <KeyRound className="h-3 w-3 text-[#0E4F7E]" />
                            </span>
                          )}
                          {t(opt.titleKey)}
                        </div>
                        <p className="mt-1 text-[11px] leading-relaxed text-neutral-600">
                          {t(opt.descKey)}
                        </p>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* SECTION 4: BALANCE PAYMENT MODE */}
              <div className="space-y-3 border-t border-neutral-100 pt-5">
                <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#16422C]">
                  <span className="flex h-5 w-5 items-center justify-center rounded-full bg-[#16422C] text-[10px] text-white">
                    4
                  </span>
                  {t('lessorExtra.createCourtGroup.section4Title')}
                </div>
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                  {[
                    {
                      id: 'AT_VENUE' as const,
                      titleKey: 'lessorExtra.createCourtGroup.balanceAtVenueTitle',
                      descKey: 'lessorExtra.createCourtGroup.balanceAtVenueDesc',
                    },
                    {
                      id: 'ONLINE_REQUIRED' as const,
                      titleKey: 'lessorExtra.createCourtGroup.balanceOnlineTitle',
                      descKey: 'lessorExtra.createCourtGroup.balanceOnlineDesc',
                    },
                    {
                      id: 'DIRECT_OPTIONAL' as const,
                      titleKey: 'lessorExtra.createCourtGroup.balanceDirectTitle',
                      descKey: 'lessorExtra.createCourtGroup.balanceDirectDesc',
                    },
                    {
                      id: 'FULL_PREPAY' as const,
                      titleKey: 'lessorExtra.createCourtGroup.balanceFullPrepayTitle',
                      descKey: 'lessorExtra.createCourtGroup.balanceFullPrepayDesc',
                    },
                  ].map((opt) => {
                    const active = balancePaymentMode === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setBalancePaymentMode(opt.id)}
                        className={`rounded-2xl border p-3 text-left transition cursor-pointer ${
                          active
                            ? 'border-[#16422C] bg-[#E7F7D4]/55 ring-2 ring-[#16422C]/25'
                            : 'border-neutral-200 bg-[#F8FAFC] hover:border-neutral-300'
                        }`}
                      >
                        <div className="text-xs font-bold text-[#0F172A]">{t(opt.titleKey)}</div>
                        <p className="mt-1 text-[11px] leading-relaxed text-neutral-600">{t(opt.descKey)}</p>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* STICKY FOOTER */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-neutral-100 bg-[#F8FAFC] px-6 py-4">
              <span className="text-[11px] text-neutral-500">
                {t('lessorExtra.createCourtGroup.footerHint')}
              </span>
              <div className="flex items-center gap-2.5">
                <ActionButton type="button" variant="outline" size="sm" onClick={onClose}>
                  {t('lessorExtra.createCourtGroup.cancelBtn')}
                </ActionButton>
                <ActionButton type="submit" disabled={submitting || !sports.length} variant="forest" size="md">
                  {t('lessorExtra.createCourtGroup.submitBtn')}
                </ActionButton>
              </div>
            </div>
          </motion.form>
        </motion.div>
      )}
    </AnimatePresence>
  );
};

