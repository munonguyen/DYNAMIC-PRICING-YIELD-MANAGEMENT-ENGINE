import React, { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AnimatePresence, motion } from 'framer-motion';
import {
  CheckCircle2,
  Clock,
  CreditCard,
  KeyRound,
  Minus,
  Package,
  Phone,
  Plus,
  QrCode,
  Sparkles,
  User,
  X,
} from 'lucide-react';
import type {
  CheckinVerificationMode,
  CourtServiceCategory,
  CourtServiceOption,
  LessorBookingOrder,
  PublishedListing,
} from '@shared/types/marketplace';
import { formatVnd } from '@shared/api/marketplaceApi';
import { getActiveLessorServices, resolveCourtThumbnail } from '@shared/data/courtServicesData';
import { ActionButton } from '@shared/components/ui/FairwayControls';
import { EXPO_EASE } from '@shared/components/ui/motionPrimitives';

interface BookingOrderDetailModalProps {
  order: LessorBookingOrder | null;
  courtListing: PublishedListing | null;
  isStaffOnly: boolean;
  onClose: () => void;
  onStartCheckIn: (order: LessorBookingOrder, mode: CheckinVerificationMode) => void;
  onMarkNoShow: (orderId: string) => void;
  onUpdateOrderAddOns: (
    orderId: string,
    nextSummary: string | undefined,
    nextAddOnTotal: number,
    nextQuantities: Record<string, number>
  ) => void;
  allowEditAddOns?: boolean;
  onOpenManageCourtServices?: (groupId: string) => void;
}

const CATEGORY_LABEL_KEYS: Record<CourtServiceCategory, string> = {
  DRINKS: 'opsExtra.staff.orderModal.category.DRINKS',
  EQUIPMENT: 'opsExtra.staff.orderModal.category.EQUIPMENT',
  SUPPORT: 'opsExtra.staff.orderModal.category.SUPPORT',
  FACILITY: 'opsExtra.staff.orderModal.category.FACILITY',
};

function maskPhoneDisplay(phone: string, fallback: string): string {
  const digits = phone.replace(/\s+/g, '');
  if (digits.length < 7) return fallback;
  return `${digits.slice(0, 4)} ••• ${digits.slice(-3)}`;
}

export const BookingOrderDetailModal: React.FC<BookingOrderDetailModalProps> = ({
  order,
  courtListing,
  isStaffOnly,
  onClose,
  onStartCheckIn,
  onMarkNoShow,
  onUpdateOrderAddOns,
  allowEditAddOns = true,
  onOpenManageCourtServices,
}) => {
  const { t, i18n } = useTranslation();
  const isVi = !i18n.resolvedLanguage?.startsWith('en');
  const [quantities, setQuantities] = useState<Record<string, number>>({});
  const [savedNotice, setSavedNotice] = useState<string | null>(null);

  const courtServices = useMemo<CourtServiceOption[]>(
    () => getActiveLessorServices(courtListing),
    [courtListing]
  );

  useEffect(() => {
    if (!order) return;
    setSavedNotice(null);
    if (order.addOnQuantities) {
      setQuantities(order.addOnQuantities);
      return;
    }
    const inferred: Record<string, number> = {};
    if (order.addOnSummary && courtServices.length > 0) {
      const parts = order.addOnSummary.split(',').map((s) => s.trim());
      for (const part of parts) {
        const match = part.match(/^(\d+)\s*x\s+(.+)$/i);
        const qty = match ? Number(match[1]) : 1;
        const namePart = (match ? match[2] : part).trim().toLowerCase();
        const found = courtServices.find(
          (svc) =>
            svc.name.toLowerCase().includes(namePart) ||
            namePart.includes(svc.name.toLowerCase())
        );
        if (found && qty > 0) {
          inferred[found.id] = qty;
        }
      }
    }
    setQuantities(inferred);
  }, [order, courtServices]);

  useEffect(() => {
    if (!order) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [order, onClose]);

  if (!order) {
    return null;
  }

  const effectiveMode: CheckinVerificationMode =
    courtListing?.checkinMode ?? order.checkinMode ?? 'QR_STAFF';
  const isDualMode = effectiveMode === 'QR_AND_PIN';
  const usesPinCounter = effectiveMode === 'PIN_COUNTER' || effectiveMode === 'MANUAL';

  const selectedList = courtServices
    .map((svc) => ({ svc, qty: quantities[svc.id] ?? 0 }))
    .filter((entry) => entry.qty > 0);

  const computedCatalogTotal = selectedList.reduce(
    (sum, item) => sum + item.svc.unitPrice * item.qty,
    0
  );
  const hasCatalogSelection = selectedList.length > 0 || Boolean(order.addOnQuantities);
  const effectiveAddOnTotal = hasCatalogSelection ? computedCatalogTotal : order.addOnTotal;
  const effectiveSummary = hasCatalogSelection
    ? selectedList.map((item) => `${item.qty}x ${item.svc.name}`).join(', ') || undefined
    : order.addOnSummary;

  const grandTotal = order.courtPrice + effectiveAddOnTotal;
  const remainingAtVenue = Math.max(0, grandTotal - order.paidEscrow);
  const hasUnsavedChanges =
    effectiveAddOnTotal !== order.addOnTotal ||
    (effectiveSummary ?? '') !== (order.addOnSummary ?? '');

  const handleSaveServices = () => {
    if (!allowEditAddOns) return;
    onUpdateOrderAddOns(order.orderId, effectiveSummary, effectiveAddOnTotal, quantities);
    setSavedNotice(t('opsExtra.staff.orderModal.savedAddOnsNotice'));
  };

  return (
    <AnimatePresence>
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        onClick={onClose}
        className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-3 sm:p-6 backdrop-blur-xs"
        role="dialog"
        aria-modal="true"
        aria-labelledby="order-detail-modal-title"
      >
        <motion.div
          initial={{ opacity: 0, scale: 0.96, y: 12 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.96, y: 12 }}
          transition={{ duration: 0.22, ease: EXPO_EASE }}
          onClick={(e) => e.stopPropagation()}
          className="flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-[28px] border border-neutral-200 bg-white shadow-[0_28px_80px_rgba(15,23,42,0.34)]"
        >
          {/* STICKY MODAL HEADER */}
          <div className="flex items-start justify-between gap-4 border-b border-neutral-100 bg-white px-6 py-4">
            <div className="flex items-start gap-3.5 min-w-0">
              <div className="h-14 w-16 sm:h-16 sm:w-20 shrink-0 overflow-hidden rounded-2xl border border-neutral-200 bg-neutral-100">
                <img
                  src={resolveCourtThumbnail(courtListing?.imageUrl, order.sportName)}
                  alt={order.groupName}
                  className="h-full w-full object-cover"
                />
              </div>
              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="tabular-nums rounded-lg bg-[#0F172A] px-2.5 py-0.5 text-xs font-bold text-white">
                    {order.orderId}
                  </span>
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                      order.status === 'CONFIRMED'
                        ? 'bg-amber-100 text-amber-900'
                        : order.status === 'COMPLETED'
                          ? 'bg-emerald-100 text-emerald-900'
                          : 'bg-rose-100 text-rose-800'
                    }`}
                  >
                    {order.status === 'CONFIRMED'
                      ? isDualMode
                        ? isVi
                          ? 'Chờ check-in QR / PIN'
                          : 'Awaiting QR / PIN check-in'
                        : usesPinCounter
                          ? t('opsExtra.staff.orderModal.status.awaitingPin')
                          : t('opsExtra.staff.orderModal.status.awaitingQr')
                      : order.status === 'COMPLETED'
                        ? t('opsExtra.staff.orderModal.status.completed')
                        : t('opsExtra.staff.orderModal.status.noShow')}
                  </span>
                  <span
                    className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                      isDualMode
                        ? 'bg-emerald-50 text-emerald-900'
                        : usesPinCounter
                          ? 'bg-[#E6F1F8] text-[#0E4F7E]'
                          : 'bg-[#F4F8F4] text-[#16422C]'
                    }`}
                  >
                    {isDualMode ? (
                      <>
                        <QrCode className="h-3 w-3" />
                        <KeyRound className="h-3 w-3" />
                        {isVi ? 'QR hoặc PIN 6 số' : 'QR or 6-digit PIN'}
                      </>
                    ) : usesPinCounter ? (
                      <>
                        <KeyRound className="h-3 w-3" /> {t('opsExtra.staff.orderModal.modePin6')}
                      </>
                    ) : (
                      <>
                        <QrCode className="h-3 w-3" /> {t('opsExtra.staff.orderModal.modeQrCounter')}
                      </>
                    )}
                  </span>
                </div>
                <h3 id="order-detail-modal-title" className="truncate text-lg font-bold text-[#0F172A]">
                  {t('opsExtra.staff.orderModal.modalTitle', { group: order.groupName })}
                </h3>
                <p className="text-xs text-neutral-500">
                  {order.unitNumber} • {order.sportName} · {order.slotLabel}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label={t('opsExtra.staff.orderModal.closeAria')}
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-neutral-200 text-neutral-500 transition hover:bg-neutral-100 hover:text-[#0F172A]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {/* SCROLLABLE BODY */}
          <div className="flex-1 overflow-y-auto px-6 py-5 space-y-5 text-xs">
            {savedNotice && (
              <div className="flex items-center gap-2 rounded-2xl border border-[#16422C]/25 bg-[#E7F7D4]/70 px-4 py-2.5 font-semibold text-[#16422C]">
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                <span>{savedNotice}</span>
              </div>
            )}

            {/* TOP INFO CARDS: CUSTOMER + PAYMENT */}
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <div className="rounded-2xl border border-neutral-200/80 bg-[#F8FAFC] p-4 space-y-2.5">
                <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-neutral-500">
                  <User className="h-3.5 w-3.5 text-[#16422C]" />
                  {t('opsExtra.staff.orderModal.customerCardTitle')}
                </div>
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-neutral-500">{t('opsExtra.staff.orderModal.customerNameLabel')}:</span>
                    <strong className="text-[#0F172A]">{order.customerName}</strong>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-neutral-500">{t('opsExtra.staff.orderModal.phoneLabel')}:</span>
                    <strong className="inline-flex items-center gap-1 text-[#0F172A] tabular-nums">
                      <Phone className="h-3 w-3 text-neutral-400" />
                      {maskPhoneDisplay(order.customerPhone, t('opsExtra.staff.orderModal.protectedPhone'))}
                    </strong>
                  </div>
                  {order.customerEmail && (
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-neutral-500">{t('opsExtra.staff.orderModal.ticketEmailLabel')}:</span>
                      <strong className="text-[#0F172A] truncate max-w-[220px]">
                        {order.customerEmail}
                      </strong>
                    </div>
                  )}
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-neutral-500">{t('opsExtra.staff.orderModal.entryAuthLabel')}:</span>
                    <strong className="text-[#16422C]">
                      {isDualMode
                        ? isVi
                          ? `Quét QR (${order.qrCode}) hoặc PIN 6 số`
                          : `Scan QR (${order.qrCode}) or 6-digit PIN`
                        : usesPinCounter
                          ? t('opsExtra.staff.orderModal.verifyPin6Email')
                          : t('opsExtra.staff.orderModal.ticketCodeValue', { code: order.qrCode })}
                    </strong>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-neutral-500">{t('opsExtra.staff.orderModal.recordedAtLabel')}:</span>
                    <span className="inline-flex items-center gap-1 font-medium text-neutral-700">
                      <Clock className="h-3 w-3 text-neutral-400" />
                      {order.createdAtLabel}
                    </span>
                  </div>
                </div>
              </div>

              <div className="rounded-2xl border border-[#16422C]/20 bg-[#F4F8F4]/70 p-4 space-y-2.5">
                <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#16422C]">
                  <CreditCard className="h-3.5 w-3.5" />
                  {t('opsExtra.staff.orderModal.paymentCardTitle', { gateway: order.paymentGateway })}
                </div>
                <div className="space-y-1.5 tabular-nums">
                  <div className="flex items-center justify-between">
                    <span className="text-neutral-600">{t('opsExtra.staff.orderModal.courtRentalFee', { unit: order.unitNumber })}:</span>
                    <span className="font-semibold text-[#0F172A]">{formatVnd(order.courtPrice)}</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-neutral-600">{t('opsExtra.staff.orderModal.venueAddOnsLabel')}:</span>
                    <span className="font-semibold text-[#16422C]">
                      +{formatVnd(effectiveAddOnTotal)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between border-t border-neutral-200/80 pt-1.5">
                    <span className="font-semibold text-[#0F172A]">{t('opsExtra.staff.orderModal.grandTotalLabel')}:</span>
                    <span className="font-bold text-[#0F172A]">{formatVnd(grandTotal)}</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-neutral-600">{t('opsExtra.staff.orderModal.paidEscrowOnlineLabel')}:</span>
                    <span className="font-bold text-[#16422C]">−{formatVnd(order.paidEscrow)}</span>
                  </div>
                  <div className="flex items-center justify-between rounded-xl bg-white px-3 py-2 border border-neutral-200/80 mt-1">
                    <span className="font-bold text-[#0F172A]">{t('opsExtra.staff.orderModal.remainingWithAddOnsLabel')}</span>
                    <span className="text-sm font-bold text-[#B45309]">
                      {formatVnd(remainingAtVenue)}
                    </span>
                  </div>
                </div>
              </div>
            </div>

            {/* FULL SERVICES MENU FOR THIS COURT */}
            <div className="rounded-2xl border border-neutral-200/90 bg-white p-4 sm:p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-neutral-100 pb-3">
                <div>
                  <div className="flex items-center gap-1.5 text-sm font-bold text-[#0F172A]">
                    <Package className="h-4 w-4 text-[#16422C]" />
                    {t('opsExtra.staff.orderModal.servicesMenuTitle', { count: courtServices.length })}
                  </div>
                  <p className="mt-0.5 text-[11px] text-neutral-500">
                    {t('opsExtra.staff.orderModal.servicesMenuSubtitle')}
                  </p>
                </div>

                {!isStaffOnly && onOpenManageCourtServices && (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenManageCourtServices(order.groupId);
                    }}
                    className="inline-flex items-center gap-1 rounded-full border border-[#16422C]/25 bg-[#F4F8F4] px-3 py-1.5 text-[11px] font-semibold text-[#16422C] hover:bg-[#E7F7D4]"
                  >
                    <Sparkles className="h-3 w-3" />
                    {t('opsExtra.staff.orderModal.manageMenuBtn')}
                  </button>
                )}
              </div>

              {/* Selected summary banner */}
              <div className="rounded-xl border border-neutral-200/80 bg-[#F8FAFC] px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2">
                <span className="text-[11.5px] text-neutral-600">
                  <strong className="text-[#0F172A]">{t('opsExtra.staff.orderModal.includedInOrder')}:</strong>{' '}
                  {effectiveSummary ? (
                    <span className="font-semibold text-[#16422C]">{effectiveSummary}</span>
                  ) : (
                    <span className="text-neutral-500">{t('opsExtra.staff.orderModal.noAddOnsSelected')}</span>
                  )}
                </span>
                <span className="tabular-nums font-bold text-[#16422C]">
                  {formatVnd(effectiveAddOnTotal)}
                </span>
              </div>
              {!allowEditAddOns && (
                <p className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-[11px] text-slate-600">
                  {isVi
                    ? 'Danh mục dịch vụ đi kèm chỉ hiển thị để đối chiếu tại quầy; không chỉnh sửa sau khi đơn đã xác nhận.'
                    : 'Add-on items are read-only for counter reference after booking confirmation.'}
                </p>
              )}

              {courtServices.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-neutral-300 bg-[#F8FAFC] p-6 text-center space-y-2">
                  <p className="font-semibold text-[#0F172A]">
                    {t('opsExtra.staff.orderModal.emptyServicesMenu')}
                  </p>
                  {!isStaffOnly && onOpenManageCourtServices && (
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onOpenManageCourtServices(order.groupId);
                      }}
                      className="inline-flex items-center gap-1 rounded-full bg-[#16422C] px-4 py-1.5 text-[11px] font-bold text-white hover:bg-[#0F172A]"
                    >
                      {t('opsExtra.staff.orderModal.addServicesForGroupBtn')}
                    </button>
                  )}
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  {courtServices.map((svc) => {
                    const qty = quantities[svc.id] ?? 0;
                    const maxAllowed = svc.maxQty ?? 10;
                    return (
                      <div
                        key={svc.id}
                        className={`flex items-center gap-3 rounded-2xl border p-3 transition ${
                          qty > 0
                            ? 'border-[#16422C]/45 bg-[#F4F8F4]/75 shadow-2xs'
                            : 'border-neutral-200/85 bg-white hover:border-neutral-300'
                        }`}
                      >
                        <img
                          src={svc.imageUrl}
                          alt={svc.name}
                          className="h-14 w-14 shrink-0 rounded-xl object-cover border border-neutral-200 bg-neutral-100"
                        />
                        <div className="min-w-0 flex-1 space-y-0.5">
                          <div className="flex items-center gap-1.5">
                            <span className="rounded-full bg-neutral-100 px-2 py-0.5 text-[9.5px] font-semibold text-neutral-600">
                              {t(CATEGORY_LABEL_KEYS[svc.category])}
                            </span>
                            {svc.popular && (
                              <span className="rounded-full bg-[#E7F7D4] px-2 py-0.5 text-[9.5px] font-bold text-[#16422C]">
                                {t('opsExtra.staff.orderModal.popularBadge')}
                              </span>
                            )}
                          </div>
                          <div className="truncate font-bold text-[#0F172A]">{svc.name}</div>
                          <div className="text-[11px] text-neutral-500 line-clamp-1">
                            {svc.description}
                          </div>
                          <div className="tabular-nums font-bold text-[#16422C]">
                            {formatVnd(svc.unitPrice)}{' '}
                            <span className="font-normal text-neutral-500">/ {svc.unitLabel}</span>
                          </div>
                        </div>

                        {/* Quick +/- Quantity Stepper */}
                        <div className="flex shrink-0 items-center gap-1">
                          <button
                            type="button"
                            disabled={!allowEditAddOns || qty <= 0 || order.status === 'NO_SHOW' || order.status === 'CANCELLED'}
                            onClick={() =>
                              setQuantities((prev) => ({
                                ...prev,
                                [svc.id]: Math.max(0, (prev[svc.id] ?? 0) - 1),
                              }))
                            }
                            aria-label={t('opsExtra.staff.orderModal.decreaseItemAria', { name: svc.name })}
                            className="flex h-10 w-10 items-center justify-center rounded-full border border-neutral-200 bg-white text-[#0F172A] hover:bg-neutral-100 disabled:opacity-40"
                          >
                            <Minus className="h-3.5 w-3.5" />
                          </button>
                          <span className="min-w-[24px] text-center tabular-nums font-bold text-[#0F172A]">
                            {qty}
                          </span>
                          <button
                            type="button"
                            disabled={
                              !allowEditAddOns ||
                              qty >= maxAllowed ||
                              order.status === 'NO_SHOW' ||
                              order.status === 'CANCELLED'
                            }
                            onClick={() =>
                              setQuantities((prev) => ({
                                ...prev,
                                [svc.id]: Math.min(maxAllowed, (prev[svc.id] ?? 0) + 1),
                              }))
                            }
                            aria-label={t('opsExtra.staff.orderModal.increaseItemAria', { name: svc.name })}
                            className="flex h-10 w-10 items-center justify-center rounded-full border border-neutral-200 bg-white text-[#0F172A] hover:bg-neutral-100 disabled:opacity-40"
                          >
                            <Plus className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* STICKY FOOTER */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-neutral-100 bg-[#F8FAFC] px-6 py-4">
            <div className="flex flex-wrap items-center gap-2">
              {order.status === 'CONFIRMED' && (
                <>
                  <ActionButton
                    variant="forest"
                    size="sm"
                    onClick={() => {
                      if (hasUnsavedChanges) handleSaveServices();
                      onClose();
                      onStartCheckIn(order, effectiveMode);
                    }}
                  >
                    {isDualMode ? (
                      <>
                        <QrCode className="mr-1 h-3.5 w-3.5" />
                        <KeyRound className="mr-1.5 h-3.5 w-3.5" />
                        {isVi ? 'Quét QR hoặc nhập PIN' : 'Scan QR or enter PIN'}
                      </>
                    ) : usesPinCounter ? (
                      <>
                        <KeyRound className="mr-1.5 h-3.5 w-3.5" />
                        {t('opsExtra.staff.orderModal.enterPinCheckInBtn')}
                      </>
                    ) : (
                      <>
                        <QrCode className="mr-1.5 h-3.5 w-3.5" />
                        {t('opsExtra.staff.orderModal.scanQrCheckInBtn')}
                      </>
                    )}
                  </ActionButton>
                  <button
                    type="button"
                    onClick={() => {
                      onMarkNoShow(order.orderId);
                      onClose();
                    }}
                    className="rounded-full border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-100"
                  >
                    {t('opsExtra.staff.orderModal.markNoShowBtn')}
                  </button>
                </>
              )}
            </div>

            <div className="flex items-center gap-2">
              {allowEditAddOns && hasUnsavedChanges && (
                <ActionButton variant="forest" size="sm" onClick={handleSaveServices}>
                  {t('opsExtra.staff.orderModal.saveAddOnsBtn')}
                </ActionButton>
              )}
              <ActionButton variant="outline" size="sm" onClick={onClose}>
                {t('opsExtra.staff.orderModal.closeBtn')}
              </ActionButton>
            </div>
          </div>
        </motion.div>
      </motion.div>
    </AnimatePresence>
  );
};
