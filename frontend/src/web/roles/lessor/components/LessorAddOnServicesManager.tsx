import React, { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type {
  CourtServiceCategory,
  CourtServiceOption,
  PublishedListing,
} from '@shared/types/marketplace';
import { formatVnd } from '@shared/api/marketplaceApi';
import {
  COURT_SERVICE_CATEGORY_LABELS,
  PRESET_SERVICE_IMAGES,
  getSuggestedTemplatesBySport,
} from '@shared/data/courtServicesData';
import { ActionButton, PillSelect } from '@shared/components/ui/FairwayControls';

interface LessorAddOnServicesManagerProps {
  listings: PublishedListing[];
  initialGroupId?: string | null;
  onUpdateListingServices: (groupId: string, nextServices: CourtServiceOption[]) => void;
  onPreviewCourt?: (listing: PublishedListing) => void;
}

export const LessorAddOnServicesManager: React.FC<LessorAddOnServicesManagerProps> = ({
  listings,
  initialGroupId,
  onUpdateListingServices,
  onPreviewCourt,
}) => {
  const { t } = useTranslation();
  const [selectedGroupId, setSelectedGroupId] = useState<string>(
    initialGroupId ?? listings[0]?.groupId ?? ''
  );

  useEffect(() => {
    if (initialGroupId && listings.some((l) => l.groupId === initialGroupId)) {
      setSelectedGroupId(initialGroupId);
    }
  }, [initialGroupId, listings]);

  useEffect(() => {
    if (!listings.some((l) => l.groupId === selectedGroupId) && listings[0]) {
      setSelectedGroupId(listings[0].groupId);
    }
  }, [listings, selectedGroupId]);

  const activeListing = useMemo(
    () => listings.find((l) => l.groupId === selectedGroupId) ?? listings[0] ?? null,
    [listings, selectedGroupId]
  );

  const [name, setName] = useState<string>('');
  const [category, setCategory] = useState<CourtServiceCategory>('DRINKS');
  const [unitPriceStr, setUnitPriceStr] = useState<string>('25000');
  const [unitLabel, setUnitLabel] = useState<string>(() => t('lessorExtra.addOnServices.defaultUnitBottle'));
  const [maxQtyStr, setMaxQtyStr] = useState<string>('10');
  const [description, setDescription] = useState<string>('');
  const [imageUrl, setImageUrl] = useState<string>(PRESET_SERVICE_IMAGES[0].url);
  const [popular, setPopular] = useState<boolean>(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  if (!activeListing) {
    return (
      <div className="rounded-[26px] border border-neutral-200 bg-white p-8 text-center text-xs text-neutral-500">
        {t('lessorExtra.addOnServices.emptyListings')}
      </div>
    );
  }

  const configuredServices = activeListing.addOnServices ?? [];
  const activeCount = configuredServices.filter((s) => s.enabled !== false).length;
  const templates = getSuggestedTemplatesBySport(activeListing.sportCode);

  const flashNotice = (msg: string) => {
    setStatusMessage(msg);
    window.setTimeout(() => setStatusMessage(null), 2600);
  };

  const handleUploadCustomImage = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setImageUrl(reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleAddCustomProduct = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    const price = Math.max(1_000, Number(unitPriceStr.replace(/\D/g, '')) || 20_000);
    const maxQty = Math.min(50, Math.max(1, Number(maxQtyStr) || 5));

    const newItem: CourtServiceOption = {
      id: `${activeListing.groupId}__custom_${Date.now()}`,
      sportCode: activeListing.sportCode,
      category,
      name: name.trim(),
      description:
        description.trim() ||
        t('lessorExtra.addOnServices.defaultDescription', { venueName: activeListing.venueName }),
      unitLabel: unitLabel.trim() || t('lessorExtra.addOnServices.defaultUnitItem'),
      unitPrice: price,
      maxQty,
      imageUrl,
      popular,
      enabled: true,
    };

    onUpdateListingServices(activeListing.groupId, [newItem, ...configuredServices]);
    setName('');
    setDescription('');
    setPopular(false);
    flashNotice(t('lessorExtra.addOnServices.addedNotice', { name: newItem.name }));
  };

  const handleImportTemplate = (tpl: CourtServiceOption) => {
    const alreadyExists = configuredServices.some(
      (s) => s.name.toLowerCase() === tpl.name.toLowerCase()
    );
    if (alreadyExists) {
      flashNotice(t('lessorExtra.addOnServices.duplicateNotice', { name: tpl.name }));
      return;
    }
    const imported: CourtServiceOption = {
      ...tpl,
      id: `${activeListing.groupId}__${tpl.id}_${Date.now().toString(36)}`,
      enabled: true,
    };
    onUpdateListingServices(activeListing.groupId, [...configuredServices, imported]);
    flashNotice(t('lessorExtra.addOnServices.importedNotice', { name: tpl.name }));
  };

  const handleToggleEnabled = (serviceId: string) => {
    const next = configuredServices.map((s) =>
      s.id === serviceId ? { ...s, enabled: s.enabled === false ? true : false } : s
    );
    onUpdateListingServices(activeListing.groupId, next);
  };

  const handleChangePrice = (serviceId: string, rawVal: string) => {
    const numeric = Math.max(0, Number(rawVal.replace(/\D/g, '')) || 0);
    const next = configuredServices.map((s) =>
      s.id === serviceId ? { ...s, unitPrice: numeric } : s
    );
    onUpdateListingServices(activeListing.groupId, next);
  };

  const handleDeleteService = (serviceId: string) => {
    const next = configuredServices.filter((s) => s.id !== serviceId);
    onUpdateListingServices(activeListing.groupId, next);
    flashNotice(t('lessorExtra.addOnServices.deletedNotice'));
  };

  const handleClearAllServices = () => {
    onUpdateListingServices(activeListing.groupId, []);
    flashNotice(t('lessorExtra.addOnServices.clearedNotice'));
  };

  return (
    <div className="space-y-6">
      {/* Top Venue Group Selector Bar */}
      <div className="rounded-[26px] border border-neutral-200/90 bg-white p-6 shadow-xs">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="space-y-1">
            <span className="text-xs font-bold uppercase tracking-[0.12em] text-[#16422C]">
              {t('lessorExtra.addOnServices.badge')}
            </span>
            <h3 className="text-xl font-bold text-[#0F172A]">
              {t('lessorExtra.addOnServices.heading')}
            </h3>
            <p className="text-xs text-neutral-500">
              {t('lessorExtra.addOnServices.subtitle')}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <PillSelect
              prefix={t('lessorExtra.addOnServices.groupSelectPrefix')}
              ariaLabel={t('lessorExtra.addOnServices.groupSelectAria')}
              value={activeListing.groupId}
              onChange={setSelectedGroupId}
              options={listings.map((l) => ({
                value: l.groupId,
                label: t('lessorExtra.addOnServices.groupOptionLabel', {
                  venueName: l.venueName,
                  sportName: l.sportName,
                  count: (l.addOnServices ?? []).filter((s) => s.enabled !== false).length,
                }),
              }))}
            />
            {onPreviewCourt && (
              <ActionButton
                variant="outline"
                size="sm"
                arrow="up-right"
                onClick={() => onPreviewCourt(activeListing)}
              >
                {t('lessorExtra.addOnServices.previewBooking')}
              </ActionButton>
            )}
          </div>
        </div>

        {statusMessage && (
          <div className="mt-4 rounded-xl border border-[#16422C]/25 bg-[#F4F8F4] px-4 py-2.5 text-xs font-semibold text-[#16422C]">
            ✓ {statusMessage}
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* LEFT 5 COLS: CREATE CUSTOM SERVICE / PRODUCT FORM */}
        <form
          onSubmit={handleAddCustomProduct}
          className="rounded-[26px] border border-neutral-200/90 bg-white p-6 shadow-xs lg:col-span-5 space-y-4 h-fit"
        >
          <div>
            <span className="text-[11px] font-bold uppercase tracking-wider text-[#0E4F7E]">
              {t('lessorExtra.addOnServices.createEyebrow')}
            </span>
            <h4 className="mt-0.5 text-base font-bold text-[#0F172A]">
              {t('lessorExtra.addOnServices.createHeading', { venueName: activeListing.venueName })}
            </h4>
          </div>

          <div className="space-y-3 text-xs">
            <div>
              <label className="mb-1 block font-semibold text-neutral-700">
                {t('lessorExtra.addOnServices.nameLabel')}
              </label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder={t('lessorExtra.addOnServices.namePlaceholder')}
                className="w-full rounded-xl border border-neutral-200 bg-[#F8FAFC] px-3.5 py-2.5 text-[#0F172A] focus:border-[#16422C] focus:bg-white focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block font-semibold text-neutral-700">{t('lessorExtra.addOnServices.categoryLabel')}</label>
                <PillSelect
                  variant="soft"
                  ariaLabel={t('lessorExtra.addOnServices.categoryAria')}
                  value={category}
                  onChange={(v) => setCategory(v as CourtServiceCategory)}
                  options={[
                    { value: 'DRINKS', label: t('lessorExtra.addOnServices.categories.DRINKS') },
                    { value: 'EQUIPMENT', label: t('lessorExtra.addOnServices.categories.EQUIPMENT') },
                    { value: 'SUPPORT', label: t('lessorExtra.addOnServices.categories.SUPPORT') },
                    { value: 'FACILITY', label: t('lessorExtra.addOnServices.categories.FACILITY') },
                  ]}
                />
              </div>

              <div>
                <label className="mb-1 block font-semibold text-neutral-700">{t('lessorExtra.addOnServices.unitPriceLabel')}</label>
                <input
                  type="number"
                  min={1000}
                  step={1000}
                  required
                  value={unitPriceStr}
                  onChange={(e) => setUnitPriceStr(e.target.value)}
                  className="w-full rounded-xl border border-neutral-200 bg-[#F8FAFC] px-3 py-2.5 tabular-nums font-semibold text-[#0F172A]"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block font-semibold text-neutral-700">
                  {t('lessorExtra.addOnServices.unitTypeLabel')}
                </label>
                <input
                  type="text"
                  value={unitLabel}
                  onChange={(e) => setUnitLabel(e.target.value)}
                  placeholder={t('lessorExtra.addOnServices.unitTypePlaceholder')}
                  className="w-full rounded-xl border border-neutral-200 bg-[#F8FAFC] px-3 py-2.5 text-[#0F172A]"
                />
              </div>

              <div>
                <label className="mb-1 block font-semibold text-neutral-700">
                  {t('lessorExtra.addOnServices.maxQtyLabel')}
                </label>
                <input
                  type="number"
                  min={1}
                  max={50}
                  value={maxQtyStr}
                  onChange={(e) => setMaxQtyStr(e.target.value)}
                  className="w-full rounded-xl border border-neutral-200 bg-[#F8FAFC] px-3 py-2.5 tabular-nums text-[#0F172A]"
                />
              </div>
            </div>

            <div>
              <label className="mb-1 block font-semibold text-neutral-700">{t('lessorExtra.addOnServices.shortDescLabel')}</label>
              <textarea
                rows={2}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder={t('lessorExtra.addOnServices.shortDescPlaceholder')}
                className="w-full rounded-xl border border-neutral-200 bg-[#F8FAFC] px-3.5 py-2 text-[#0F172A] focus:border-[#16422C] focus:bg-white focus:outline-none"
              />
            </div>

            {/* Product Image Picker + Custom File Upload */}
            <div className="space-y-2 rounded-2xl border border-neutral-200/80 bg-[#F8FAFC] p-3.5">
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-[#0F172A]">{t('lessorExtra.addOnServices.imageHeading')}</span>
                <label className="cursor-pointer rounded-full bg-white border border-neutral-200 px-3 py-1 text-[11px] font-semibold text-[#16422C] hover:border-[#16422C]">
                  {t('lessorExtra.addOnServices.uploadImage')}
                  <input
                    type="file"
                    accept="image/*"
                    onChange={handleUploadCustomImage}
                    className="hidden"
                  />
                </label>
              </div>

              <div className="flex items-center gap-3">
                <img
                  src={imageUrl}
                  alt={t('lessorExtra.addOnServices.imagePreviewAlt')}
                  className="h-14 w-20 shrink-0 rounded-xl object-cover border border-neutral-200 bg-white"
                />
                <PillSelect
                  variant="field"
                  ariaLabel={t('lessorExtra.addOnServices.presetImageAria')}
                  value={
                    PRESET_SERVICE_IMAGES.some((p) => p.url === imageUrl) ? imageUrl : 'CUSTOM'
                  }
                  onChange={(v) => {
                    if (v !== 'CUSTOM') setImageUrl(v);
                  }}
                  options={[
                    ...(!PRESET_SERVICE_IMAGES.some((p) => p.url === imageUrl)
                      ? [{ value: 'CUSTOM', label: t('lessorExtra.addOnServices.customUploadedImage') }]
                      : []),
                    ...PRESET_SERVICE_IMAGES.map((img) => ({
                      value: img.url,
                      label: t('lessorExtra.addOnServices.presetImageOption', { label: img.label }),
                    })),
                  ]}
                />
              </div>
            </div>

            <label className="flex items-center gap-2 pt-1 cursor-pointer">
              <input
                type="checkbox"
                checked={popular}
                onChange={(e) => setPopular(e.target.checked)}
                className="rounded border-neutral-300 text-[#16422C]"
              />
              <span className="text-neutral-700 font-medium">
                {t('lessorExtra.addOnServices.popularLabel')}
              </span>
            </label>
          </div>

          <ActionButton type="submit" variant="forest" size="md" fullWidth>
            {t('lessorExtra.addOnServices.submitBtn')}
          </ActionButton>
        </form>

        {/* RIGHT 7 COLS: CURRENT VENUE INVENTORY + QUICK INDUSTRY SUGGESTIONS */}
        <div className="lg:col-span-7 space-y-6">
          {/* Active Configured Products of This Court */}
          <div className="rounded-[26px] border border-neutral-200/90 bg-white p-6 shadow-xs space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-neutral-100 pb-4">
              <div>
                <h4 className="text-base font-bold text-[#0F172A]">
                  {t('lessorExtra.addOnServices.inventoryHeading', {
                    active: activeCount,
                    total: configuredServices.length,
                  })}
                </h4>
                <p className="text-xs text-neutral-500">
                  {t('lessorExtra.addOnServices.inventorySubtitle')}
                </p>
              </div>

              {configuredServices.length > 0 && (
                <button
                  type="button"
                  onClick={handleClearAllServices}
                  className="rounded-full border border-rose-200 bg-rose-50 px-3 py-1 text-[11px] font-semibold text-rose-700 hover:bg-rose-100"
                >
                  {t('lessorExtra.addOnServices.clearAllBtn', { count: configuredServices.length })}
                </button>
              )}
            </div>

            {configuredServices.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-neutral-300 bg-[#F8FAFC] p-8 text-center space-y-2">
                <div className="text-sm font-semibold text-[#0F172A]">
                  {t('lessorExtra.addOnServices.emptyInventoryTitle')}
                </div>
                <p className="text-xs text-neutral-500">
                  {t('lessorExtra.addOnServices.emptyInventoryDesc')}
                </p>
              </div>
            ) : (
              <div className="divide-y divide-neutral-100">
                {configuredServices.map((srv) => {
                  const isEnabled = srv.enabled !== false;
                  return (
                    <div
                      key={srv.id}
                      className={`flex flex-col gap-3 py-3.5 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between ${
                        isEnabled ? '' : 'opacity-55'
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0 flex-1">
                        <img
                          src={srv.imageUrl}
                          alt={srv.name}
                          className="h-13 w-18 shrink-0 rounded-xl object-cover border border-neutral-200"
                        />
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="truncate text-xs sm:text-[13px] font-bold text-[#0F172A]">
                              {srv.name}
                            </span>
                            <span className="rounded-full bg-[#F1F5F9] px-2 py-0.5 text-[10px] font-semibold text-neutral-600">
                              {t(`lessorExtra.addOnServices.categories.${srv.category}`, {
                                defaultValue: COURT_SERVICE_CATEGORY_LABELS[srv.category],
                              })}
                            </span>
                          </div>
                          <div className="mt-0.5 text-[11px] text-neutral-500 truncate">
                            {t('lessorExtra.addOnServices.unitMeta', {
                              unit: srv.unitLabel,
                              maxQty: srv.maxQty,
                            })}
                          </div>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <div className="flex items-center rounded-xl border border-neutral-200 bg-[#F8FAFC] px-2.5 py-1 text-xs">
                          <input
                            type="number"
                            step={1000}
                            min={0}
                            aria-label={t('lessorExtra.addOnServices.priceInputAria', { name: srv.name })}
                            value={srv.unitPrice}
                            onChange={(e) => handleChangePrice(srv.id, e.target.value)}
                            className="w-22 bg-transparent tabular-nums font-bold text-[#16422C] focus:outline-none"
                          />
                          <span className="text-[10.5px] text-neutral-400">₫</span>
                        </div>

                        <button
                          type="button"
                          onClick={() => handleToggleEnabled(srv.id)}
                          className={`rounded-full px-3 py-1 text-[11px] font-semibold ${
                            isEnabled
                              ? 'bg-[#E7F7D4] text-[#204E18]'
                              : 'bg-neutral-200 text-neutral-600'
                          }`}
                        >
                          {isEnabled
                            ? t('lessorExtra.addOnServices.statusActive')
                            : t('lessorExtra.addOnServices.statusHidden')}
                        </button>

                        <button
                          type="button"
                          onClick={() => handleDeleteService(srv.id)}
                          className="rounded-full border border-neutral-200 px-2.5 py-1 text-[11px] font-medium text-neutral-500 hover:border-rose-300 hover:text-rose-600"
                        >
                          {t('lessorExtra.addOnServices.deleteBtn')}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Optional Quick-Import Industry Templates */}
          {templates.length > 0 && (
            <div className="rounded-[26px] border border-neutral-200/90 bg-white p-6 shadow-xs space-y-3.5">
              <div>
                <span className="text-[11px] font-bold uppercase tracking-wider text-[#16422C]">
                  {t('lessorExtra.addOnServices.templatesEyebrow', { sportName: activeListing.sportName })}
                </span>
                <p className="mt-0.5 text-xs text-neutral-500">
                  {t('lessorExtra.addOnServices.templatesSubtitle')}
                </p>
              </div>

              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                {templates.map((tpl) => {
                  const added = configuredServices.some(
                    (s) => s.name.toLowerCase() === tpl.name.toLowerCase()
                  );
                  return (
                    <div
                      key={tpl.id}
                      className="flex items-center justify-between gap-2.5 rounded-2xl border border-neutral-200/80 bg-[#F8FAFC] p-2.5 text-xs"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <img
                          src={tpl.imageUrl}
                          alt={tpl.name}
                          className="h-10 w-12 shrink-0 rounded-lg object-cover"
                        />
                        <div className="min-w-0">
                          <div className="truncate font-semibold text-[#0F172A]">{tpl.name}</div>
                          <div className="tabular-nums text-[11px] text-[#16422C] font-semibold">
                            {t('lessorExtra.addOnServices.suggestedPrice', {
                              price: formatVnd(tpl.unitPrice),
                              unit: tpl.unitLabel,
                            })}
                          </div>
                        </div>
                      </div>

                      <button
                        type="button"
                        disabled={added}
                        onClick={() => handleImportTemplate(tpl)}
                        className={`shrink-0 rounded-full px-3 py-1 text-[11px] font-semibold transition-colors ${
                          added
                            ? 'bg-neutral-200 text-neutral-500 cursor-default'
                            : 'border border-[#16422C] bg-white text-[#16422C] hover:bg-[#16422C] hover:text-[#E7F7D4]'
                        }`}
                      >
                        {added
                          ? t('lessorExtra.addOnServices.templateAdded')
                          : t('lessorExtra.addOnServices.templateImportBtn')}
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

