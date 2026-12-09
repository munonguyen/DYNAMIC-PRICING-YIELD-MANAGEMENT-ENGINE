import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { CountryCode } from 'libphonenumber-js/max';
import { motion } from 'framer-motion';
import { QRCodeSVG } from 'qrcode.react';
import { Check, Lock, QrCode, ShieldCheck, Store } from 'lucide-react';
import type {
  AuthSession,
  BookingPaymentStatus,
  CheckoutProvider,
  CheckoutContactProfile,
  CancelBookingResult,
  HoldSlotResult,
  MyTicketRecord,
  PaymentPlanMode,
  PriceQuote,
  PublishedListing,
  RoleCode,
  VenueAnnouncement,
} from '@shared/types/marketplace';
import { formatSlotWindow, formatVnd, marketplaceApi } from '@shared/api/marketplaceApi';
import { getActiveLessorServices } from '@shared/data/courtServicesData';
import { isValidVietnamTaxCode } from '@shared/utils/lessorLegalValidator';
import { EXPO_EASE, ScrollReveal } from '@shared/components/ui/motionPrimitives';
import { ActionButton } from '@shared/components/ui/FairwayControls';
import { CheckoutPaymentQr } from './CheckoutPaymentQr';
import { PaymentSagaNotice } from '@shared/components/ui/PaymentSagaNotice';
import { CustomerBalancePayment } from './CustomerBalancePayment';
import { BookingCourtPicker, type BookingCourtPickerControls } from './BookingCourtPicker';
import { CourtPlayBadges } from '@shared/components/court-discovery/CourtPlayBadges';
import { CheckoutContactFields } from './CheckoutContactFields';
import { resolveTicketPassDisplay } from '@shared/utils/checkinMode';
import { contactNameError, contactPhoneCountry, normalizedContactEmail, normalizedContactPhone } from '@shared/utils/contactDetails';

interface BookingPipelineAndQrSectionProps {
  activeListing: PublishedListing | null;
  activeQuote: PriceQuote | null;
  activeRole?: RoleCode;
  session?: AuthSession | null;
  isHoldExpired?: boolean;
  venueAnnouncements: VenueAnnouncement[];
  onBackToCourts: () => void;
  onRequireLogin?: () => void;
  onOpenAnnouncementsPage: () => void;
  holdResult: HoldSlotResult | null;
  cancelResult: CancelBookingResult | null;
  busyStep: string | null;
  countdownLabel: string;
  onHoldSlot: () => Promise<void>;
  courtPicker: BookingCourtPickerControls;
  onCancelBooking: (venueInitiated: boolean) => Promise<void>;
  onResetFlow: () => void;
  selectedServiceQuantities?: Record<string, number>;
  onChangeServiceQuantity?: (serviceId: string, nextQty: number) => void;
}

const QR_PROVIDER_CODES = ['PAYOS'] as const;

export const BookingPipelineAndQrSection: React.FC<BookingPipelineAndQrSectionProps> = ({
  activeListing,
  activeQuote,
  activeRole = 'USER',
  session = null,
  isHoldExpired = false,
  venueAnnouncements,
  onBackToCourts,
  onRequireLogin,
  onOpenAnnouncementsPage,
  holdResult,
  cancelResult,
  busyStep,
  countdownLabel,
  onHoldSlot,
  courtPicker,
  onCancelBooking,
  onResetFlow,
  selectedServiceQuantities = {},
  onChangeServiceQuantity,
}) => {
  const { t, i18n } = useTranslation();
  const qrProviders = QR_PROVIDER_CODES.map((code) => ({
    code,
    title: t(`userExtra.booking.providers.${code}.title`),
    detail: t(`userExtra.booking.providers.${code}.detail`),
  }));
  const stateMessage = (status: BookingPaymentStatus['paymentStatus']) =>
    t(`userExtra.booking.stateMessages.${status}`);
  const [planMode, setPlanMode] = useState<PaymentPlanMode>('DEPOSIT_ESCROW');
  const [providers, setProviders] = useState<CheckoutProvider[] | null>(null);
  const [providersError, setProvidersError] = useState(false);
  const [providerRequest, setProviderRequest] = useState(0);
  const [ticketError, setTicketError] = useState<string | null>(null);
  const [paymentStatus, setPaymentStatus] = useState<BookingPaymentStatus | null>(null);
  const [paymentBusy, setPaymentBusy] = useState(false);
  const [statusError, setStatusError] = useState<string | null>(null);
  const [rememberedReservation, setRememberedReservation] = useState<string | null>(null);
  const [statusRequest, setStatusRequest] = useState(0);
  const [customerName, setCustomerName] = useState<string>(session?.fullName ?? '');
  const [customerPhone, setCustomerPhone] = useState<string>('');
  const [phoneCountry, setPhoneCountry] = useState<CountryCode>('VN');
  const [contactVerified, setContactVerified] = useState(false);
  const editedContact = useRef({ name: false, phone: false, email: false });
  const autofillContact = useCallback((profile: CheckoutContactProfile) => {
    if (!editedContact.current.name) setCustomerName(profile.fullName);
    if (!editedContact.current.email) setCustomerEmail(profile.email);
    if (!editedContact.current.phone && profile.phone) {
      setPhoneCountry(contactPhoneCountry(profile.phone));
      setCustomerPhone(profile.phone);
    }
  }, []);
  const [customerEmail, setCustomerEmail] = useState<string>(session?.email ?? '');
  const [bookingNote, setBookingNote] = useState<string>('');
  const [needVatInvoice, setNeedVatInvoice] = useState<boolean>(false);
  const [vatCompanyName, setVatCompanyName] = useState<string>('');
  const [vatTaxCode, setVatTaxCode] = useState<string>('');
  const [paymentError, setPaymentError] = useState<string | null>(null);
  const [simHoursBefore, setSimHoursBefore] = useState(14);
  const [venueCancelMode, setVenueCancelMode] = useState(false);
  const [confirmVenueCancel, setConfirmVenueCancel] = useState(false);
  const [escrowRulesAccepted, setEscrowRulesAccepted] = useState(false);
  const [myTicket, setMyTicket] = useState<MyTicketRecord | null>(null);
  const [resendEmailStatus, setResendEmailStatus] = useState<string | null>(null);
  const [sendingEmail, setSendingEmail] = useState(false);
  const ownerId = session?.userId;
  const trackingKey =
    ownerId && activeListing?.groupId && activeQuote?.slotStart
      ? `arenapulse:checkout:${ownerId}:${activeListing.groupId}:${activeQuote.slotStart}`
      : null;
  const matchingHold =
    holdResult &&
      activeListing &&
      activeQuote &&
      holdResult.userId === ownerId &&
      holdResult.groupId === activeListing.groupId &&
      holdResult.slotStart === activeQuote.slotStart
      ? holdResult
      : null;
  const trackedReservation = matchingHold?.reservationId ?? rememberedReservation;
  const currentPayment = paymentStatus?.reservationId === trackedReservation ? paymentStatus : null;
  const state = currentPayment?.paymentStatus;
  const sagaBlocksNewCharge = Boolean(currentPayment?.saga && !['EXPIRED_UNPAID', 'CANCELLED_UNPAID'].includes(currentPayment.saga.state));
  const fullyPaid = currentPayment?.remainingAtVenue === 0 && (state === 'VERIFIED'
    || (state === 'NO_DEPOSIT' && currentPayment.reservationStatus === 'COMPLETED' && (currentPayment.paidAtVenue ?? 0) > 0));
  const issued = state === 'VERIFIED' || state === 'NO_DEPOSIT';
  const activeTicket = issued && myTicket?.reservationId === trackedReservation ? myTicket : null;
  const enabledQrProviders = qrProviders.filter(({ code }) => providers?.includes(code));
  const selectedProvider = enabledQrProviders[0];
  const shownProvider = currentPayment?.provider ?? selectedProvider?.code;
  const activePaymentQr = state === 'PENDING' ? currentPayment?.paymentQr : null;

  useEffect(() => {
    editedContact.current = { name: false, phone: false, email: false };
    setCustomerName(session?.fullName ?? '');
    setCustomerEmail(session?.email ?? '');
    setCustomerPhone('');
    setPhoneCountry('VN');
    setContactVerified(false);
  }, [ownerId]);

  useEffect(() => {
    if (ownerId) {
      window.sessionStorage.removeItem(`arenapulse:checkout:${ownerId}`);
    }
    if (!trackingKey) {
      setRememberedReservation(null);
      setPaymentStatus(null);
      setPaymentError(null);
      return;
    }
    setRememberedReservation(window.sessionStorage.getItem(trackingKey));
    window.sessionStorage.removeItem(`${trackingKey}:url`);
    setMyTicket(null);
    setPaymentStatus(null);
    setPaymentError(null);
    setStatusError(null);
    const location = window.location;
    const params = new URLSearchParams(location.search);
    if (params.has('orderCode') && params.has('status')) {
      // Return parameters are navigation hints; only the signed webhook confirms money.
      for (const key of ['orderCode', 'status', 'code', 'cancel', 'id']) params.delete(key);
      window.history.replaceState({}, '', `${location.pathname}${params.size ? `?${params}` : ''}${location.hash}`);
    }
  }, [ownerId, trackingKey]);

  const balancePaymentMode = matchingHold?.balancePaymentMode ?? activeListing?.balancePaymentMode ?? 'AT_VENUE';
  const hasNoDeposit = matchingHold ? matchingHold.depositAmount === 0 : activeListing?.depositPercent === 0;
  const requiresFullPrepay = balancePaymentMode === 'FULL_PREPAY' || balancePaymentMode === 'ONLINE_REQUIRED' && hasNoDeposit;
  const requiresOnlineBalanceBeforeCheckin = balancePaymentMode === 'ONLINE_REQUIRED';
  const allowsDirectBooking = balancePaymentMode === 'DIRECT_OPTIONAL'
    || hasNoDeposit && ['AT_VENUE', 'ONLINE_OPTIONAL'].includes(balancePaymentMode);
  const effectivePlanMode: PaymentPlanMode = requiresFullPrepay ? 'FULL_ONLINE'
    : hasNoDeposit && planMode === 'DEPOSIT_ESCROW' ? allowsDirectBooking ? 'AT_VENUE' : 'FULL_ONLINE' : planMode;

  useEffect(() => {
    if (requiresFullPrepay) {
      setPlanMode('FULL_ONLINE');
    } else if (!allowsDirectBooking) {
      setPlanMode(mode => mode === 'AT_VENUE' ? 'DEPOSIT_ESCROW' : mode);
    }
  }, [requiresFullPrepay, allowsDirectBooking]);

  useEffect(() => {
    setProviders(null);
    setProvidersError(false);
    if (!ownerId) return;
    const request = new AbortController();
    marketplaceApi.getCheckoutProviders(
      request.signal,
      activeListing?.tenantId,
      activeListing?.groupId,
    ).then(data => {
      if (!request.signal.aborted) setProviders(data);
    }).catch(() => {
      if (!request.signal.aborted) {
        setProviders([]);
        setProvidersError(true);
      }
    });
    return () => request.abort();
  }, [ownerId, providerRequest, activeListing?.tenantId, activeListing?.groupId]);

  useEffect(() => {
    if (trackingKey && matchingHold?.reservationId) {
      window.sessionStorage.setItem(trackingKey, matchingHold.reservationId);
      setRememberedReservation(matchingHold.reservationId);
    }
  }, [trackingKey, matchingHold?.reservationId]);

  useEffect(() => {
    if (
      trackingKey &&
      (fullyPaid || state === 'CANCELLED' || state === 'EXPIRED')
    ) {
      window.sessionStorage.removeItem(trackingKey);
    }
  }, [trackingKey, fullyPaid, state]);

  useEffect(() => {
    if (!ownerId || !trackedReservation) return;
    const request = new AbortController();
    let inFlight = false;
    let complete = false;
    let delay = 4000;
    let timer: number | undefined;

    async function refresh() {
      if (inFlight || complete || request.signal.aborted || document.hidden) return;
      window.clearTimeout(timer);
      inFlight = true;
      try {
        const status = await marketplaceApi.getBookingPaymentStatus(trackedReservation!, request.signal);
        if (request.signal.aborted) return;
        setPaymentStatus(status);
        setStatusError(null);
        complete = ['VERIFIED', 'NO_DEPOSIT', 'REFUNDED'].includes(status.paymentStatus)
          || (status.paymentStatus === 'CANCELLED' && status.reservationStatus === 'CANCELLED');
        if (status.saga && !['BOOKING_CONFIRMED', 'REFUNDED', 'EXPIRED_UNPAID', 'CANCELLED_UNPAID'].includes(status.saga.state)) complete = false;
        delay = ['REVIEW_REQUIRED', 'REFUND_PENDING', 'EXPIRED'].includes(status.paymentStatus) ? 15000 : 4000;
      } catch {
        if (!request.signal.aborted) setStatusError(t('userExtra.booking.statusCheckError'));
        delay = Math.min(30000, delay * 2);
      } finally {
        inFlight = false;
        if (!complete && !request.signal.aborted && !document.hidden) {
          timer = window.setTimeout(refresh, delay);
        }
      }
    }

    void refresh();
    document.addEventListener('visibilitychange', refresh);
    return () => {
      request.abort();
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [ownerId, trackedReservation, statusRequest, cancelResult]);

  useEffect(() => {
    setMyTicket(null);
    setTicketError(null);
    if (!ownerId || !issued || !trackedReservation) return;
    const request = new AbortController();
    marketplaceApi.getMyTicket(trackedReservation, request.signal).then(ticket => {
      if (request.signal.aborted) return;
      if (!ticket) throw new Error(t('userExtra.booking.ticketMissingError'));
      setMyTicket(ticket);
    }).catch(() => {
      if (!request.signal.aborted) setTicketError(t('userExtra.booking.ticketLoadError'));
    });
    return () => request.abort();
  }, [ownerId, trackedReservation, issued, statusRequest, cancelResult]);

  useEffect(() => {
    const onBalanceUpdated = (event: Event) => {
      const status = (event as CustomEvent<BookingPaymentStatus>).detail;
      if (status?.reservationId !== trackedReservation) return;
      setPaymentStatus(status);
      setStatusError(null);
      setStatusRequest(value => value + 1);
    };
    window.addEventListener('arenapulse:balance-updated', onBalanceUpdated);
    return () => window.removeEventListener('arenapulse:balance-updated', onBalanceUpdated);
  }, [trackedReservation]);

  const handleSendQrEmailNow = async (reservationId: string, targetEmail: string) => {
    if (!targetEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(targetEmail)) {
      setResendEmailStatus(t('userExtra.booking.emailInvalidBeforeResend'));
      return;
    }
    setSendingEmail(true);
    setResendEmailStatus(null);
    try {
      const res = await marketplaceApi.resendQrTicketEmail(reservationId, targetEmail);
      setResendEmailStatus(res.detailMessage);
    } catch (err) {
      setResendEmailStatus(err instanceof Error ? err.message : t('userExtra.booking.resendEmailFailed'));
    } finally {
      setSendingEmail(false);
    }
  };

  useEffect(() => {
    if (session?.fullName && !customerName) setCustomerName(session.fullName);
    if (session?.email && !customerEmail) setCustomerEmail(session.email);
  }, [session, customerName, customerEmail]);

  const basePrice = activeListing?.basePrice ?? 0;
  const orderCancelled = Boolean(cancelResult || currentPayment?.reservationStatus === 'CANCELLED');
  const recordedPrice = currentPayment && !orderCancelled
    ? currentPayment.remainingAtVenue + (state === 'VERIFIED' ? currentPayment.paidAmount : 0) : null;
  const lockedPrice = currentPayment?.lockedPrice ?? activeTicket?.lockedPrice ?? matchingHold?.lockedPrice ?? recordedPrice ?? activeQuote?.currentPrice ?? activeListing?.basePrice ?? 0;
  const dynamicDelta = lockedPrice - basePrice;
  const depositPct = activeListing?.depositPercent ?? 0;
  const depositAmount = matchingHold?.depositAmount ?? Math.floor((lockedPrice * depositPct) / 100);

  const sportServices = getActiveLessorServices(activeListing);
  const selectedServiceItems = sportServices
    .map((service) => ({ service, quantity: selectedServiceQuantities[service.id] ?? 0 }))
    .filter((entry) => entry.quantity > 0);
  const addOnsTotal = selectedServiceItems.reduce(
    (sum, item) => sum + item.service.unitPrice * item.quantity,
    0
  );
  const grandTotal = lockedPrice + addOnsTotal;

  const isAtVenuePlan = state === 'NO_DEPOSIT'
    || (!issued && currentPayment?.requestedAmount == null && effectivePlanMode === 'AT_VENUE');
  const payableNow = issued && currentPayment
    ? currentPayment.paidAmount
    : currentPayment?.requestedAmount ?? (isAtVenuePlan ? 0 : effectivePlanMode === 'FULL_ONLINE' ? lockedPrice : depositAmount);
  const remainingAtVenue = issued && currentPayment ? currentPayment.remainingAtVenue : Math.max(0, lockedPrice - payableNow);
  const displaysFullPayment = payableNow > 0 && payableNow === lockedPrice;
  const canStartPayment = Boolean(!isAtVenuePlan && matchingHold && selectedProvider && !isHoldExpired && !cancelResult
    && (state === 'NOT_STARTED' || state === 'FAILED'));
  const canConfirmAtVenue = Boolean(isAtVenuePlan && allowsDirectBooking && matchingHold
    && !isHoldExpired && !cancelResult && state === 'NOT_STARTED');
  const directUnavailableReason = !allowsDirectBooking
    ? requiresFullPrepay ? t('userExtra.booking.directUnavailableFullPrepay')
      : requiresOnlineBalanceBeforeCheckin ? t('userExtra.booking.directUnavailableOnlineRequired')
        : depositAmount === 0 ? t('userExtra.booking.directUnavailableAutoConfirm')
          : t('userExtra.booking.directUnavailableDepositRequired')
    : state === 'FAILED' ? t('userExtra.booking.directUnavailableFailedOnline')
      : null;
  const paymentLocked = Boolean(paymentBusy || issued || state === 'PENDING' || state === 'REVIEW_REQUIRED' || cancelResult);
  const canVenueOperate = activeRole === 'STAFF' || activeRole === 'MANAGER' || activeRole === 'ADMIN';
  const choosePlan = (mode: PaymentPlanMode) => {
    setPlanMode(mode);
    setEscrowRulesAccepted(false);
    setPaymentError(null);
  };

  const previewRefundPct = venueCancelMode
    ? 100
    : simHoursBefore >= 11
      ? 100
      : simHoursBefore >= 4
        ? 50
        : 0;
  const policyDepositAmount = isAtVenuePlan ? 0 : depositAmount;
  const previewRefundVnd = Math.floor((policyDepositAmount * previewRefundPct) / 100);
  const previewForfeitVnd = policyDepositAmount - previewRefundVnd;

  const currentStage = issued ? 4 : trackedReservation ? 3 : 2;

  const validateAndSubmitPayment = async () => {
    setPaymentError(null);
    if ((!canStartPayment && !canConfirmAtVenue) || paymentBusy || !matchingHold) return;
    if (!escrowRulesAccepted) {
      setPaymentError(t('userExtra.booking.acceptRulesRequired'));
      return;
    }
    const nameError = contactNameError(customerName);
    const cleanPhone = normalizedContactPhone(customerPhone, phoneCountry);
    const cleanEmail = normalizedContactEmail(customerEmail);
    if (nameError || !cleanPhone || !contactVerified) {
      setPaymentError(nameError ?? (!cleanPhone ? t('userExtra.booking.phoneInvalid')
        : !cleanEmail ? t('userExtra.booking.emailInvalid') : t('userExtra.booking.emailVerifyRequired')));
      document.getElementById('checkout-contact-verification')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }
    if (needVatInvoice) {
      if (vatCompanyName.trim().length < 3 || !isValidVietnamTaxCode(vatTaxCode)) {
        setPaymentError(t('userExtra.booking.vatInvalid'));
        return;
      }
    }
    const customer = {
      customerName: customerName.normalize('NFC').trim().replace(/\s+/gu, ' '),
      customerPhone: cleanPhone,
      customerEmail: cleanEmail ?? '',
      needVatInvoice,
      vatCompanyName: vatCompanyName.trim() || undefined,
      vatTaxCode: vatTaxCode.trim() || undefined,
      bookingNote: bookingNote.trim() || undefined,
    };
    setPaymentBusy(true);
    try {
      if (canConfirmAtVenue) {
        await marketplaceApi.confirmPayAtVenue(matchingHold.reservationId, customer);
      } else if (selectedProvider) {
        await marketplaceApi.createInlineQrPayment(selectedProvider.code, matchingHold, { ...customer, amount: payableNow });
      }
    } catch (error) {
      setPaymentError(error instanceof Error ? error.message : isAtVenuePlan
        ? t('userExtra.booking.confirmAtVenueFailed')
        : t('userExtra.booking.createPaymentFailed'));
    } finally {
      setPaymentBusy(false);
      setStatusRequest(value => value + 1);
    }
  };

  const steps = [
    { step: 1, title: t('userExtra.booking.step1Title'), sub: t('userExtra.booking.step1Sub') },
    { step: 2, title: t('userExtra.booking.step2Title'), sub: t('userExtra.booking.step2Sub') },
    {
      step: 3,
      title: isAtVenuePlan ? t('userExtra.booking.step3DirectTitle') : t('userExtra.booking.step3OnlineTitle'),
      sub: isAtVenuePlan ? t('userExtra.booking.step3DirectSub') : t('userExtra.booking.step3OnlineSub'),
    },
    { step: 4, title: t('userExtra.booking.step4Title'), sub: t('userExtra.booking.step4Sub') },
  ];

  const matchingVenueNotice =
    venueAnnouncements.find((a) => a.venueName === activeListing?.venueName) ??
    venueAnnouncements[0];

  // Hard Authentication Gate: Customers MUST log in before holding a court or paying
  if (!session) {
    return (
      <section id="booking-flow" className="bg-[#F6F8F6] py-16 sm:py-24">
        <div className="mx-auto max-w-[820px] px-4 sm:px-8">
          <ScrollReveal className="rounded-[30px] border border-neutral-200/90 bg-white p-5 sm:p-10 shadow-[0_24px_60px_rgba(15,23,42,0.06)] space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-bold uppercase tracking-[0.12em] text-[#16422C]">
                {t('userExtra.booking.authGateEyebrow')}
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-50 border border-amber-200 px-3 py-1 text-[11px] font-semibold text-amber-900">
                <Lock className="h-3 w-3" />
                {t('userExtra.booking.authGateStatus')}
              </span>
            </div>

            <div>
              <h2 className="text-2xl sm:text-[32px] font-bold tracking-[-0.025em] leading-tight text-[#0F172A]">
                {t('userExtra.booking.authGateTitle')}
              </h2>
              <p className="mt-2.5 text-sm leading-relaxed text-neutral-600">
                {t('userExtra.booking.authGateDesc')}
              </p>
            </div>

            {activeListing && (
              <div className="flex items-center gap-4 rounded-2xl border border-[#16422C]/20 bg-[#F4F8F4] p-4">
                <img
                  src={activeListing.imageUrl || '/images/real-pickleball-outdoor.jpg'}
                  alt={activeListing.groupName}
                  className="h-16 w-24 shrink-0 rounded-xl object-cover border border-neutral-200 bg-white"
                />
                <div className="min-w-0 text-xs">
                  <span className="font-semibold text-[#16422C]">
                    {t('userExtra.booking.authGateHoldingLabel')}
                  </span>
                  <div className="mt-0.5 truncate text-sm font-bold text-[#0F172A]">
                    {activeListing.groupName}
                  </div>
                  <div className="mt-0.5 text-neutral-600">
                    {activeListing.venueName} • {t('userExtra.booking.authGateTempTotal')}{' '}
                    <strong className="tabular-nums text-[#16422C]">
                      {formatVnd(grandTotal)}
                    </strong>
                  </div>
                </div>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-neutral-100 pt-5">
              <ActionButton variant="outline" size="md" arrow="back" onClick={onBackToCourts}>
                {t('userExtra.booking.authGateBackBtn')}
              </ActionButton>
              <ActionButton
                variant="forest"
                size="lg"
                arrow="right"
                onClick={() => onRequireLogin?.()}
              >
                {t('userExtra.booking.authGateLoginCta')}
              </ActionButton>
            </div>
          </ScrollReveal>
        </div>
      </section>
    );
  }

  return (
    <section id="booking-flow" className="bg-[#F6F8F6] py-16 sm:py-20">
      <div className="mx-auto max-w-[1400px] px-4 sm:px-8">
        {/* Top Breadcrumb & Venue Operational Notice */}
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={onBackToCourts}
            className="inline-flex items-center gap-1.5 rounded-full border border-neutral-200 bg-white px-4 py-1.5 text-xs font-semibold text-[#0F172A] hover:border-neutral-400"
          >
            <span aria-hidden="true">←</span>
            <span>{t('userExtra.booking.backToCourtsAndSlots')}</span>
          </button>

          {matchingVenueNotice && (
            <button
              type="button"
              onClick={onOpenAnnouncementsPage}
              className="rounded-full bg-white border border-neutral-200 px-4 py-1.5 text-xs text-neutral-600 hover:border-[#16422C]"
            >
              {t('userExtra.booking.venueNoticePrefix')} <strong className="text-[#0F172A]">{matchingVenueNotice.title}</strong> →
            </button>
          )}
        </div>

        {/* Section Header */}
        <ScrollReveal className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <div className="text-xs font-semibold uppercase tracking-[0.12em] text-[#16422C]">
              {t('userExtra.booking.sectionEyebrow')}
            </div>
            <h2 className="mt-2.5 text-3xl sm:text-[42px] font-semibold tracking-[-0.03em] leading-[1.12] text-[#0F172A]">
              {t('userExtra.booking.sectionTitle')}
            </h2>
          </div>

          {matchingHold && (
            <button
              type="button"
              onClick={() => {
                if (trackingKey) window.sessionStorage.removeItem(trackingKey);
                setRememberedReservation(null);
                setPaymentStatus(null);
                onResetFlow();
              }}
              className="fairway-interactive self-start rounded-full border border-neutral-300 bg-white px-4 py-2 text-xs font-semibold text-[#0F172A]"
            >
              {t('userExtra.booking.bookAnotherSlotBtn')}
            </button>
          )}
        </ScrollReveal>

        {/* Clean 4-Stage Progress Bar */}
        <ScrollReveal delay={0.04} className="mt-8 grid grid-cols-2 gap-3 sm:grid-cols-4">
          {steps.map(({ step, title, sub }) => {
            const done = currentStage >= step;
            const current = currentStage === step;
            return (
              <div
                key={step}
                className={`rounded-2xl p-4 border transition-colors ${current
                  ? 'bg-[#0F172A] text-white border-[#0F172A] shadow-md'
                  : done
                    ? 'bg-white text-[#0F172A] border-[#16422C]/35'
                    : 'bg-white/60 text-neutral-400 border-neutral-200/80'
                  }`}
              >
                <span
                  className={`inline-flex rounded-full px-2.5 py-0.5 tabular-nums text-[11px] font-semibold ${current
                    ? 'bg-[#E7F7D4] text-[#204E18]'
                    : done
                      ? 'bg-[#16422C] text-white'
                      : 'bg-neutral-100 text-neutral-400'
                    }`}
                >
                  {t('userExtra.booking.stepBadge', { step })}
                </span>
                <div className="mt-2.5 text-sm font-semibold">{title}</div>
                <div className={`mt-0.5 text-[11px] ${current ? 'text-white/75' : 'text-neutral-500'}`}>
                  {sub}
                </div>
              </div>
            );
          })}
        </ScrollReveal>

        <div className="mt-8 grid grid-cols-1 items-start gap-8 lg:grid-cols-12">
          {/* LEFT 7 COLUMNS */}
          <div className="lg:col-span-7 space-y-6">
            {activeListing && activeQuote && !matchingHold && !trackedReservation && !issued && (
              <BookingCourtPicker
                key={`${activeListing.groupId}:${activeQuote.slotStart}:${activeQuote.durationSlots ?? 1}`}
                listing={activeListing}
                slotStart={activeQuote.slotStart}
                durationSlots={activeQuote.durationSlots ?? 1}
                controls={courtPicker}
                disabled={busyStep === 'HOLD'}
              />
            )}
            {/* BLOCK 1: Choose deposit, full online payment, or eligible direct booking. */}
            <ScrollReveal className="rounded-[26px] border border-neutral-200/90 bg-white p-4 sm:p-7 shadow-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-base sm:text-lg font-semibold text-[#0F172A]">
                  {t('userExtra.booking.block1Title')}
                </h3>
                <div className="flex flex-wrap items-center gap-2">
                  {requiresFullPrepay && (
                    <span className="rounded-full bg-[#E6F1F8] px-2.5 py-0.5 text-[11px] font-semibold text-[#0E4F7E]">
                      {t('userExtra.booking.fullPrepayBadge')}
                    </span>
                  )}
                  {requiresOnlineBalanceBeforeCheckin && (
                    <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-semibold text-amber-900">
                      {t('userExtra.booking.onlineBalanceRequiredBadge')}
                    </span>
                  )}
                  {paymentLocked && <span className="text-xs text-neutral-600">{t('userExtra.booking.planLockedLabel')}</span>}
                </div>
              </div>

              <div className="mt-4 grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                <button
                  type="button"
                  disabled={paymentLocked || requiresFullPrepay || hasNoDeposit}
                  onClick={() => choosePlan('DEPOSIT_ESCROW')}
                  aria-pressed={!isAtVenuePlan && !displaysFullPayment}
                  className={`rounded-2xl p-4 text-left border transition-colors ${!isAtVenuePlan && !displaysFullPayment
                    ? 'border-[#16422C] bg-[#F4F8F4] ring-1 ring-[#16422C]'
                    : 'border-neutral-200 bg-white hover:border-neutral-300'
                    } disabled:opacity-60 disabled:cursor-not-allowed`}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-[#16422C]">
                      {t('userExtra.booking.depositPlanTitle', { pct: depositPct })}
                    </span>
                    <span className="rounded-full bg-[#E7F7D4] px-2 py-0.5 text-[10px] font-semibold text-[#204E18]">
                      {requiresFullPrepay || hasNoDeposit ? t('userExtra.booking.notApplicableBadge') : t('userExtra.booking.recommendedBadge')}
                    </span>
                  </div>
                  <div className="mt-2 tabular-nums text-xl font-bold text-[#0F172A]">
                    {formatVnd(depositAmount)}
                  </div>
                  <p className="mt-1 text-xs text-neutral-500">
                    {t('userExtra.booking.remainingDescPrefix', { amount: formatVnd(Math.max(0, grandTotal - depositAmount)) })}{' '}
                    {requiresOnlineBalanceBeforeCheckin
                      ? t('userExtra.booking.remainingDescOnlineRequired')
                      : t('userExtra.booking.remainingDescFlexible')}
                    {addOnsTotal > 0 ? ` ${t('userExtra.booking.remainingAddonsSuffix')}` : '.'}
                  </p>
                </button>

                <button
                  type="button"
                  disabled={paymentLocked}
                  onClick={() => choosePlan('FULL_ONLINE')}
                  aria-pressed={!isAtVenuePlan && displaysFullPayment}
                  className={`rounded-2xl p-4 text-left border transition-colors ${displaysFullPayment
                    ? 'border-[#16422C] bg-[#F4F8F4] ring-1 ring-[#16422C]'
                    : 'border-neutral-200 bg-white hover:border-neutral-300'
                    } disabled:opacity-75 disabled:cursor-not-allowed`}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-[#0E4F7E]">
                      {t('userExtra.booking.fullPlanTitle')}
                    </span>
                    <span className="rounded-full bg-[#E6F1F8] px-2 py-0.5 text-[10px] font-semibold text-[#0E4F7E]">
                      {t('userExtra.booking.fullPlanBadge')}
                    </span>
                  </div>
                  <div className="mt-2 tabular-nums text-xl font-bold text-[#0F172A]">
                    {formatVnd(lockedPrice)}
                  </div>
                  <p className="mt-1 text-xs text-neutral-500">
                    {addOnsTotal > 0
                      ? t('userExtra.booking.fullPlanAddonsNote', { amount: formatVnd(addOnsTotal) })
                      : t('userExtra.booking.fullPlanNoAddonsNote', { pct: depositPct })}
                  </p>
                </button>

                <button
                  type="button"
                  disabled={paymentLocked || Boolean(directUnavailableReason)}
                  onClick={() => choosePlan('AT_VENUE')}
                  aria-pressed={isAtVenuePlan}
                  aria-describedby="direct-payment-conditions"
                  className={`sm:col-span-2 rounded-2xl border p-4 text-left transition-colors ${isAtVenuePlan
                    ? 'border-[#16422C] bg-[#F4F8F4] ring-1 ring-[#16422C]'
                    : 'border-neutral-200 bg-white hover:border-neutral-300'
                    } disabled:cursor-not-allowed disabled:opacity-60`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-[#16422C]">{t('userExtra.booking.atVenuePlanTitle')}</span>
                    <span className="rounded-full bg-[#E6F1F8] px-2 py-0.5 text-[10px] font-semibold text-[#0E4F7E]">
                      {directUnavailableReason ? t('userExtra.booking.atVenueUnavailableBadge') : t('userExtra.booking.atVenueConditionalBadge')}
                    </span>
                  </div>
                  <div className="mt-2 text-xl font-bold tabular-nums text-[#0F172A]">
                    {formatVnd(lockedPrice)} <span className="text-xs font-medium text-neutral-500">{t('userExtra.booking.atVenuePriceSuffix')}</span>
                  </div>
                  <p className="mt-1 text-xs text-neutral-600">
                    {t('userExtra.booking.atVenuePlanSummary', { amount: formatVnd(lockedPrice) })}
                    {addOnsTotal > 0 && ` ${t('userExtra.booking.atVenueAddonsNote', { amount: formatVnd(addOnsTotal) })}`}
                    {` ${t('userExtra.booking.atVenueTicketDisclaimer')}`}
                  </p>
                </button>
              </div>
              <p id="direct-payment-conditions" className="mt-3 text-xs leading-relaxed text-neutral-500">
                {directUnavailableReason ?? t('userExtra.booking.directDefaultConditions')}
              </p>
            </ScrollReveal>

            <ScrollReveal delay={0.05} className="rounded-[26px] border border-neutral-200/90 bg-white p-4 sm:p-7 shadow-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-base sm:text-lg font-semibold text-[#0F172A]">{t('userExtra.booking.block2Title')}</h3>
                <span className="rounded-full bg-[#F4F8F4] border border-[#DCE7E0] px-2.5 py-0.5 text-[11px] font-semibold text-[#16422C]">
                  {isAtVenuePlan ? t('userExtra.booking.methodDirectTitle') : t('userExtra.booking.methodTransferTitle')}
                </span>
              </div>

              {(() => {
                const transferActive = !isAtVenuePlan;
                const directDisabled = paymentLocked || Boolean(directUnavailableReason);
                const transferDisabled = paymentLocked || (isAtVenuePlan && state !== 'NOT_STARTED');
                const onlinePreviewAmount =
                  payableNow > 0
                    ? payableNow
                    : requiresFullPrepay || hasNoDeposit
                      ? lockedPrice
                      : depositAmount;
                const selectTransferMethod = () => {
                  if (transferDisabled) return;
                  if (isAtVenuePlan) {
                    choosePlan(requiresFullPrepay || hasNoDeposit ? 'FULL_ONLINE' : 'DEPOSIT_ESCROW');
                  }
                };
                const selectDirectMethod = () => {
                  if (directDisabled) return;
                  choosePlan('AT_VENUE');
                };

                return (
                  <div className="mt-4 space-y-3">
                    <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2" role="radiogroup" aria-label={t('userExtra.booking.block2Title')}>
                      {/* Method 1: Bank Transfer (QR) */}
                      <button
                        type="button"
                        role="radio"
                        aria-checked={transferActive}
                        disabled={transferDisabled}
                        onClick={selectTransferMethod}
                        className={`group flex flex-col justify-between rounded-2xl border p-4 text-left transition-all ${transferActive
                          ? 'border-[#16422C] bg-[#F4F8F4] ring-1 ring-[#16422C] shadow-xs'
                          : 'border-neutral-200 bg-white hover:border-neutral-300'
                          } disabled:cursor-not-allowed disabled:opacity-70`}
                      >
                        <div>
                          <div className="flex items-start justify-between gap-2">
                            <span
                              className={`inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl transition-colors ${transferActive
                                ? 'bg-[#16422C] text-white'
                                : 'bg-neutral-100 text-neutral-600 group-hover:bg-[#E7F7D4]/70 group-hover:text-[#16422C]'
                                }`}
                            >
                              <QrCode className="h-5 w-5" />
                            </span>
                            <div className="flex items-center gap-1.5">
                              <span className="rounded-full bg-[#E7F7D4] px-2.5 py-0.5 text-[10.5px] font-semibold text-[#16422C]">
                                {t('userExtra.booking.methodTransferBadge')}
                              </span>
                              {transferActive && (
                                <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-[#16422C] text-white" aria-hidden="true">
                                  <Check className="h-3 w-3" />
                                </span>
                              )}
                            </div>
                          </div>

                          <div className="mt-3 text-sm font-bold text-[#0F172A]">
                            {t('userExtra.booking.methodTransferTitle')}
                          </div>
                          <p className="mt-1 text-xs leading-relaxed text-neutral-600">
                            {t('userExtra.booking.methodTransferDesc')}
                          </p>
                        </div>

                        <div className="mt-3.5 border-t border-neutral-200/70 pt-2.5 text-[11px] font-semibold tabular-nums text-[#16422C]">
                          {t('userExtra.booking.methodTransferFooter', { amount: formatVnd(onlinePreviewAmount) })}
                        </div>
                      </button>

                      {/* Method 2: Direct at Venue */}
                      <button
                        type="button"
                        role="radio"
                        aria-checked={isAtVenuePlan}
                        disabled={directDisabled}
                        onClick={selectDirectMethod}
                        className={`group flex flex-col justify-between rounded-2xl border p-4 text-left transition-all ${isAtVenuePlan
                          ? 'border-[#16422C] bg-[#F4F8F4] ring-1 ring-[#16422C] shadow-xs'
                          : 'border-neutral-200 bg-white hover:border-neutral-300'
                          } disabled:cursor-not-allowed disabled:opacity-60`}
                      >
                        <div>
                          <div className="flex items-start justify-between gap-2">
                            <span
                              className={`inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl transition-colors ${isAtVenuePlan
                                ? 'bg-[#16422C] text-white'
                                : 'bg-neutral-100 text-neutral-600 group-hover:bg-[#E7F7D4]/70 group-hover:text-[#16422C]'
                                }`}
                            >
                              <Store className="h-5 w-5" />
                            </span>
                            <div className="flex items-center gap-1.5">
                              <span
                                className={`rounded-full px-2.5 py-0.5 text-[10.5px] font-semibold ${directUnavailableReason
                                  ? 'bg-neutral-100 text-neutral-600'
                                  : 'bg-[#E6F1F8] text-[#0E4F7E]'
                                  }`}
                              >
                                {directUnavailableReason
                                  ? t('userExtra.booking.methodDirectUnavailableBadge')
                                  : t('userExtra.booking.methodDirectBadge')}
                              </span>
                              {isAtVenuePlan && (
                                <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-[#16422C] text-white" aria-hidden="true">
                                  <Check className="h-3 w-3" />
                                </span>
                              )}
                            </div>
                          </div>

                          <div className="mt-3 text-sm font-bold text-[#0F172A]">
                            {t('userExtra.booking.methodDirectTitle')}
                          </div>
                          <p className="mt-1 text-xs leading-relaxed text-neutral-600">
                            {t('userExtra.booking.methodDirectDesc', { amount: formatVnd(lockedPrice) })}
                          </p>
                        </div>

                        <div className="mt-3.5 border-t border-neutral-200/70 pt-2.5 text-[11px] font-medium text-neutral-600">
                          {directUnavailableReason ? directUnavailableReason : t('userExtra.booking.methodDirectFooter')}
                        </div>
                      </button>
                    </div>

                    {transferActive && providersError && (
                      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5">
                        <p role="alert" className="text-xs font-medium text-rose-700">{t('userExtra.booking.providersLoadError')}</p>
                        <ActionButton variant="outline" size="sm" onClick={() => setProviderRequest(value => value + 1)}>
                          {t('userExtra.booking.reloadProvidersBtn')}
                        </ActionButton>
                      </div>
                    )}

                    {transferActive && !providersError && enabledQrProviders.length === 0 && (
                      <p className="rounded-xl border border-neutral-200 bg-[#F8F9FA] px-3.5 py-2.5 text-xs text-neutral-600" role="status">
                        {providers === null ? t('userExtra.booking.checkingProviders') : t('userExtra.booking.noProvidersConfigured')}
                      </p>
                    )}
                  </div>
                );
              })()}
            </ScrollReveal>

            {/* BLOCK 3: Booker Contact & VAT Invoice */}
            <ScrollReveal delay={0.08} className="rounded-[26px] border border-neutral-200/90 bg-white p-4 sm:p-7 shadow-xs">
              <h3 className="text-base sm:text-lg font-semibold text-[#0F172A]">
                {t('userExtra.booking.block3Title')}
              </h3>

              <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 text-xs">
                <CheckoutContactFields
                  ownerId={ownerId} reservationId={trackedReservation} locked={paymentLocked} holdExpired={isHoldExpired}
                  name={customerName} phone={customerPhone} email={customerEmail} country={phoneCountry}
                  onNameChange={value => { editedContact.current.name = true; setCustomerName(value); }}
                  onPhoneChange={value => { editedContact.current.phone = true; setCustomerPhone(value); }}
                  onEmailChange={value => { editedContact.current.email = true; setCustomerEmail(value); }}
                  onCountryChange={value => { editedContact.current.phone = true; setPhoneCountry(value); setCustomerPhone(''); }}
                  onAutofill={autofillContact} onVerifiedChange={setContactVerified}
                />
                <div className="sm:col-span-2">
                  <label htmlFor="booker-note" className="mb-1 block font-medium text-neutral-700">
                    {t('userExtra.booking.noteLabel')}
                  </label>
                  <input
                    id="booker-note"
                    name="bookingNote"
                    type="text"
                    disabled={paymentLocked}
                    placeholder={t('userExtra.booking.notePlaceholder')}
                    value={bookingNote}
                    onChange={(e) => setBookingNote(e.target.value)}
                    className="w-full rounded-xl border border-neutral-200 bg-[#F8F9FA] px-3.5 py-2.5 text-sm text-[#0F172A] placeholder:text-neutral-400"
                  />
                </div>
              </div>

              <label className="mt-4 inline-flex items-center gap-2 text-xs font-medium text-neutral-600 cursor-pointer">
                <input
                  type="checkbox"
                  name="needVatInvoice"
                  disabled={paymentLocked}
                  checked={needVatInvoice}
                  onChange={(e) => setNeedVatInvoice(e.target.checked)}
                  className="h-4 w-4 rounded accent-[#16422C]"
                />
                <span>{t('userExtra.booking.vatCheckboxLabel')}</span>
              </label>

              {needVatInvoice && (
                <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2 rounded-2xl border border-neutral-200 bg-[#F8F9FA] p-3.5 text-xs">
                  <div>
                    <label className="mb-1 block font-medium text-neutral-700">{t('userExtra.booking.vatCompanyLabel')}</label>
                    <input
                      type="text"
                      disabled={paymentLocked}
                      placeholder={t('userExtra.booking.vatCompanyPlaceholder')}
                      value={vatCompanyName}
                      onChange={(e) => setVatCompanyName(e.target.value)}
                      className="w-full rounded-xl border border-neutral-200 bg-white px-3 py-2 text-sm text-[#0F172A]"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block font-medium text-neutral-700">{t('userExtra.booking.vatTaxCodeLabel')}</label>
                    <input
                      type="text"
                      disabled={paymentLocked}
                      placeholder={t('userExtra.booking.vatTaxCodePlaceholder')}
                      value={vatTaxCode}
                      onChange={(e) => setVatTaxCode(e.target.value)}
                      className="w-full rounded-xl border border-neutral-200 bg-white px-3 py-2 tabular-nums text-sm text-[#0F172A]"
                    />
                  </div>
                </div>
              )}
            </ScrollReveal>

            {/* BLOCK 3B: Payment, Settlement & Cancellation Rules */}
            <ScrollReveal delay={0.09} className="rounded-[26px] border border-[#16422C]/25 bg-[#F4F8F4] p-4 sm:p-7 shadow-xs space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="inline-flex items-center gap-2 text-sm sm:text-base font-bold text-[#16422C]">
                  <ShieldCheck className="h-5 w-5 shrink-0" />
                  {isAtVenuePlan ? t('userExtra.booking.block3bTitleAtVenue') : t('userExtra.booking.block3bTitleOnline')}
                </div>
                <span className="rounded-full bg-white px-3 py-1 text-[11px] font-semibold text-[#16422C] border border-[#16422C]/20">
                  {isAtVenuePlan ? t('userExtra.booking.block3bBadgeAtVenue') : t('userExtra.booking.block3bBadgeOnline')}
                </span>
              </div>
              {isAtVenuePlan ? (
                <ul className="space-y-2 pl-4 text-xs leading-relaxed text-neutral-700 list-disc">
                  <li>{t('userExtra.booking.atVenueRule1Before')} <strong>{formatVnd(lockedPrice)}</strong>{t('userExtra.booking.atVenueRule1After')}</li>
                  <li>{t('userExtra.booking.atVenueRule2')}</li>
                  <li>{t('userExtra.booking.atVenueRule3')}</li>
                  <li>{t('userExtra.booking.atVenueRule4')}</li>
                  <li>{t('userExtra.booking.atVenueRule5')}</li>
                </ul>
              ) : <>
                <p className="text-xs text-neutral-700 leading-relaxed">
                  {t('userExtra.booking.onlineRulesIntroBefore')}{' '}
                  <strong>{t('userExtra.booking.onlineRulesIntroProviders')}</strong> {t('userExtra.booking.onlineRulesIntroAfter')}
                </p>
                <ol className="space-y-2 text-xs text-neutral-700 leading-relaxed list-decimal pl-4">
                  <li>
                    <strong>{t('userExtra.booking.onlineRule1Title')}</strong> {t('userExtra.booking.onlineRule1Body')}
                  </li>
                  <li>
                    <strong>{t('userExtra.booking.onlineRule2Title')}</strong> {t('userExtra.booking.onlineRule2Prefix')}{' '}
                    {requiresOnlineBalanceBeforeCheckin
                      ? t('userExtra.booking.onlineRule2OnlineRequired')
                      : t('userExtra.booking.onlineRule2Flexible')}{' '}
                    {t('userExtra.booking.onlineRule2Suffix')}
                  </li>
                  <li>
                    <strong>{t('userExtra.booking.onlineRule3Title')}</strong> {t('userExtra.booking.onlineRule3Before')} <strong>{t('userExtra.booking.onlineRule3Bold')}</strong> {t('userExtra.booking.onlineRule3After')}
                  </li>
                  <li>
                    <strong>{t('userExtra.booking.onlineRule4Title')}</strong> {t('userExtra.booking.onlineRule4Before', { pct: depositPct })} <strong>{t('userExtra.booking.onlineRule4Bold')}</strong>.
                  </li>
                  <li>
                    <strong>{t('userExtra.booking.onlineRule5Title')}</strong> {t('userExtra.booking.onlineRule5Before')}{' '}
                    <strong>{t('userExtra.booking.onlineRule5Bold', { pct: depositPct })}</strong> {t('userExtra.booking.onlineRule5After')}
                  </li>
                </ol>
              </>}

              <div
                id="escrow-rules-confirm"
                className={`mt-4 rounded-2xl border p-3.5 transition-colors ${escrowRulesAccepted || paymentLocked
                  ? 'border-[#16422C]/35 bg-white'
                  : 'border-amber-300 bg-amber-50/80'
                  }`}
              >
                <label className="flex items-start gap-3 cursor-pointer text-xs text-[#0F172A]">
                  <input
                    type="checkbox"
                    name="escrowRulesAccepted"
                    checked={escrowRulesAccepted || paymentLocked}
                    disabled={paymentLocked}
                    onChange={(e) => {
                      setEscrowRulesAccepted(e.target.checked);
                      if (e.target.checked) setPaymentError(null);
                    }}
                    className="mt-0.5 h-4 w-4 shrink-0 rounded accent-[#16422C]"
                  />
                  <span className="leading-relaxed">
                    <strong>{t('userExtra.booking.consentBold')}</strong>{' '}
                    {isAtVenuePlan
                      ? t('userExtra.booking.consentTextAtVenue')
                      : t('userExtra.booking.consentTextOnline')}
                  </span>
                </label>
                <div className="mt-2 pl-7 text-[11px] font-semibold">
                  {escrowRulesAccepted || paymentLocked ? (
                    <span className="text-[#16422C]">{isAtVenuePlan ? t('userExtra.booking.consentConfirmedAtVenue') : t('userExtra.booking.consentConfirmedOnline')}</span>
                  ) : (
                    <span className="text-amber-800">{t('userExtra.booking.consentPendingHint')}</span>
                  )}
                </div>
              </div>
            </ScrollReveal>

            {/* BLOCK 4: Frozen Cancellation Policy & Refund Calculator */}
            <ScrollReveal delay={0.1} className="rounded-[26px] border border-neutral-200/90 bg-white p-4 sm:p-7 shadow-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-base sm:text-lg font-semibold text-[#0F172A]">
                    {isAtVenuePlan ? t('userExtra.booking.block4TitleAtVenue') : t('userExtra.booking.block4TitleOnline')}
                  </h3>
                  <p className="mt-0.5 text-xs text-neutral-500">
                    {isAtVenuePlan
                      ? t('userExtra.booking.block4SubtitleAtVenue')
                      : t('userExtra.booking.block4SubtitleOnline', { pct: depositPct })}
                  </p>
                </div>

                {!isAtVenuePlan && <label className="inline-flex items-center gap-2 text-xs font-medium text-[#16422C] cursor-pointer">
                  <input
                    type="checkbox"
                    name="previewVenueCancel"
                    checked={venueCancelMode}
                    onChange={(e) => setVenueCancelMode(e.target.checked)}
                    className="h-4 w-4 rounded accent-[#16422C]"
                  />
                  <span>{t('userExtra.booking.previewVenueCancelLabel')}</span>
                </label>}
              </div>

              {!isAtVenuePlan && <>
                <div className="mt-4 grid grid-cols-1 gap-2.5 text-center text-xs sm:grid-cols-3">
                  <div className="rounded-xl bg-[#F4F8F4] p-3 border border-[#16422C]/20">
                    <div className="font-semibold text-[#16422C]">{t('userExtra.booking.tier11hTitle')}</div>
                    <div className="mt-0.5 tabular-nums font-bold text-[#0F172A]">{t('userExtra.booking.tier11hDesc')}</div>
                  </div>
                  <div className="rounded-xl bg-[#F8F9FA] p-3 border border-neutral-200">
                    <div className="font-semibold text-[#0E4F7E]">{t('userExtra.booking.tier4to11hTitle')}</div>
                    <div className="mt-0.5 tabular-nums font-bold text-[#0F172A]">{t('userExtra.booking.tier4to11hDesc')}</div>
                  </div>
                  <div className="rounded-xl bg-[#F8F9FA] p-3 border border-neutral-200">
                    <div className="font-semibold text-neutral-600">{t('userExtra.booking.tierUnder4hTitle')}</div>
                    <div className="mt-0.5 tabular-nums font-bold text-neutral-700">{t('userExtra.booking.tierUnder4hDesc')}</div>
                  </div>
                </div>

                <div className="mt-5">
                  <div className="mb-1.5 flex justify-between text-xs">
                    <label htmlFor="refund-hours" className="text-neutral-600">
                      {t('userExtra.booking.refundCalcLabel')}
                    </label>
                    <span className="tabular-nums font-semibold text-[#0F172A]">
                      {t('userExtra.booking.refundCalcHours', { hours: simHoursBefore })}
                    </span>
                  </div>
                  <input
                    id="refund-hours"
                    name="simHoursBefore"
                    type="range"
                    min={0}
                    max={24}
                    step={1}
                    disabled={venueCancelMode}
                    value={simHoursBefore}
                    onChange={(e) => setSimHoursBefore(Number(e.target.value))}
                    className="w-full accent-[#16422C] disabled:opacity-40"
                  />
                </div>

              </>}
              <div className="mt-4 flex flex-wrap items-center justify-between gap-4 rounded-2xl bg-[#F6F8F6] px-4 py-3">
                <div className="flex items-center gap-6 text-xs">
                  <div>
                    <span className="text-neutral-500 block">{isAtVenuePlan ? t('userExtra.booking.refundOnlineLabel') : t('userExtra.booking.refundEstimatedLabel', { pct: previewRefundPct })}</span>
                    <strong className="tabular-nums text-base text-[#16422C]">
                      {formatVnd(previewRefundVnd)}
                    </strong>
                  </div>
                  <div>
                    <span className="text-neutral-500 block">{t('userExtra.booking.forfeitProtectionLabel')}</span>
                    <strong className="tabular-nums text-base text-neutral-700">
                      {formatVnd(previewForfeitVnd)}
                    </strong>
                  </div>
                </div>

                {matchingHold && !cancelResult && state !== 'PENDING' && (
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        void onCancelBooking(false)
                          .catch(error => setPaymentError(error instanceof Error ? error.message : t('userExtra.booking.cancelBookingError')))
                      }
                      className="fairway-interactive rounded-full border border-neutral-300 bg-white px-4 py-2 text-xs font-medium text-[#0F172A] hover:border-[#0F172A]"
                    >
                      {t('userExtra.booking.cancelBookingBtn')}
                    </button>

                    {canVenueOperate && !confirmVenueCancel && (
                      <button
                        type="button"
                        onClick={() => setConfirmVenueCancel(true)}
                        className="fairway-interactive rounded-full border border-rose-300 bg-rose-50 px-4 py-2 text-xs font-semibold text-rose-800 hover:bg-rose-100"
                      >
                        {t('userExtra.booking.venueCancelBtn')}
                      </button>
                    )}

                    {canVenueOperate && confirmVenueCancel && (
                      <div className="flex flex-wrap items-center gap-2 rounded-xl border border-rose-300 bg-rose-50 px-3 py-1.5 text-xs">
                        <span className="font-semibold text-rose-900">
                          {t('userExtra.booking.venueCancelConfirmPrompt')}
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            setConfirmVenueCancel(false);
                            void onCancelBooking(true)
                              .catch(error => setPaymentError(error instanceof Error ? error.message : t('userExtra.booking.venueCancelError')));
                          }}
                          className="rounded-full bg-rose-700 px-3 py-1 font-bold text-white hover:bg-rose-800"
                        >
                          {t('userExtra.booking.venueCancelConfirmBtn')}
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmVenueCancel(false)}
                          className="rounded-full border border-neutral-300 bg-white px-3 py-1 font-medium text-neutral-700"
                        >
                          {t('userExtra.booking.closeBtn')}
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </ScrollReveal>
          </div>

          {/* RIGHT 5 COLUMNS */}
          <div className="lg:col-span-5 lg:sticky lg:top-22 space-y-6">
            <div className="rounded-[28px] border border-neutral-200 bg-white p-4 sm:p-7 shadow-[0_20px_50px_rgba(15,23,42,0.07)]">
              <div className="flex items-start justify-between gap-3 border-b border-neutral-100 pb-4">
                <div className="flex items-center gap-3.5 min-w-0">
                  <img
                    src={activeListing?.imageUrl || '/images/real-pickleball-outdoor.jpg'}
                    alt=""
                    className="h-14 w-16 shrink-0 rounded-2xl object-cover"
                  />
                  <div className="min-w-0">
                    <div className="truncate text-xs font-medium text-[#0E4F7E]">
                      {activeListing?.venueName ?? t('userExtra.booking.fallbackVenueName')}
                    </div>
                    <h3 className="mt-0.5 text-base font-semibold leading-snug text-[#0F172A]">
                      {activeListing?.groupName ?? t('userExtra.booking.fallbackGroupName')}
                    </h3>
                    {activeListing && <CourtPlayBadges listing={activeListing} compact />}
                  </div>
                </div>
                <span
                  className={`shrink-0 rounded-full px-2.5 py-1 tabular-nums text-[11px] font-semibold ${isHoldExpired
                    ? 'bg-rose-100 text-rose-700'
                    : 'bg-[#E7F7D4] text-[#204E18]'
                    }`}
                >
                  {countdownLabel}
                </span>
              </div>

              <div className="mt-4 grid grid-cols-2 gap-2.5 rounded-2xl bg-[#F8F9FA] p-3.5 text-xs">
                <div>
                  <span className="text-[10px] text-neutral-400 block">{t('userExtra.booking.slotWindowLabel')}</span>
                  <strong className="tabular-nums text-[#0F172A]">
                    {activeQuote
                      ? formatSlotWindow(activeQuote.slotStart, activeQuote.slotEnd)
                      : t('userExtra.booking.fallbackSlotWindow')}
                  </strong>
                </div>
                <div>
                  <span className="text-[10px] text-neutral-400 block">{t('userExtra.booking.physicalCourtLabel')}</span>
                  <strong className="tabular-nums text-[#16422C]">
                    {activeTicket?.unitNumber ?? matchingHold?.unitNumber ?? courtPicker.selection?.label ?? t('userExtra.booking.autoAssignOnHold')}
                  </strong>
                </div>
              </div>

              <div className="mt-5 space-y-2.5 border-b border-neutral-100 pb-4 text-xs">
                <div className="flex justify-between text-neutral-600">
                  <span>{t('userExtra.booking.basePriceLabel', { minutes: activeListing?.slotMinutes ?? 60 })}</span>
                  <span className="tabular-nums font-medium text-[#0F172A]">
                    {formatVnd(basePrice)}
                  </span>
                </div>

                <div className="flex justify-between text-neutral-600">
                  <span>
                    {t('userExtra.booking.dynamicAdjLabel')} (
                    {activeQuote
                      ? `${activeQuote.audit.timeMultiplier.toFixed(2)}×${activeQuote.audit.matrixMultiplier.toFixed(2)}`
                      : '1.00×'}
                    )
                  </span>
                  <span
                    className={`tabular-nums font-medium ${dynamicDelta <= 0 ? 'text-[#16422C]' : 'text-[#0E4F7E]'
                      }`}
                  >
                    {dynamicDelta >= 0 ? `+${formatVnd(dynamicDelta)}` : formatVnd(dynamicDelta)}
                  </span>
                </div>

                <div className="flex justify-between text-neutral-600">
                  <span>{t('userExtra.booking.playerFeeLabel')}</span>
                  <span className="font-medium text-[#16422C]">{t('userExtra.booking.playerFeeFree')}</span>
                </div>

                {activeListing?.provider && (
                  <div className="rounded-xl bg-[#F4F8FB] border border-[#0E4F7E]/15 p-3 space-y-1">
                    <div className="flex justify-between text-[11px]">
                      <span className="text-neutral-500">{t('userExtra.booking.providerLabel')}</span>
                      <span className="font-semibold text-[#0F172A] truncate max-w-[200px]">
                        {activeListing.provider.providerName}
                      </span>
                    </div>
                    <div className="text-[10.5px] text-neutral-500">
                      {t('userExtra.booking.refundPolicyNote')}
                    </div>
                  </div>
                )}

                {selectedServiceItems.length > 0 && (
                  <div className="rounded-xl border border-[#16422C]/20 bg-[#F4F8F4]/70 p-3 space-y-2">
                    <div className="flex items-center justify-between text-[11px] font-semibold text-[#16422C]">
                      <span>{t('userExtra.booking.addonsSelectedLabel', { count: selectedServiceItems.length })}</span>
                      <span className="tabular-nums">+{formatVnd(addOnsTotal)}</span>
                    </div>
                    <div className="space-y-1.5">
                      {selectedServiceItems.map(({ service, quantity }) => (
                        <div
                          key={service.id}
                          className="flex items-center justify-between gap-2 text-[11px]"
                        >
                          <div className="min-w-0 flex-1 text-neutral-700 truncate">
                            <span className="font-semibold text-[#0F172A]">{quantity}×</span>{' '}
                            {service.name}
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            {!paymentLocked && onChangeServiceQuantity && (
                              <div className="inline-flex items-center gap-1 rounded-full border border-neutral-200 bg-white px-1 py-0.5">
                                <button
                                  type="button"
                                  aria-label={t('userExtra.booking.decreaseServiceAria', { name: service.name })}
                                  onClick={() => onChangeServiceQuantity(service.id, quantity - 1)}
                                  className="h-4 w-4 rounded-full text-[10px] font-bold text-neutral-600 hover:bg-neutral-100"
                                >
                                  −
                                </button>
                                <button
                                  type="button"
                                  aria-label={t('userExtra.booking.increaseServiceAria', { name: service.name })}
                                  disabled={quantity >= service.maxQty}
                                  onClick={() =>
                                    onChangeServiceQuantity(
                                      service.id,
                                      Math.min(service.maxQty, quantity + 1)
                                    )
                                  }
                                  className="h-4 w-4 rounded-full text-[10px] font-bold text-[#16422C] hover:bg-[#E7F7D4] disabled:opacity-40"
                                >
                                  +
                                </button>
                              </div>
                            )}
                            <span className="tabular-nums font-semibold text-[#0F172A]">
                              {formatVnd(service.unitPrice * quantity)}
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                <div className="flex justify-between pt-1.5 text-sm font-semibold text-[#0F172A]">
                  <span>
                    {addOnsTotal > 0 ? t('userExtra.booking.grandTotalWithAddons') : t('userExtra.booking.grandTotalCourtOnly')}
                  </span>
                  <span className="tabular-nums">{formatVnd(grandTotal)}</span>
                </div>
              </div>

              {!orderCancelled && <div className="mt-4 space-y-2">
                <div className="flex items-baseline justify-between">
                  <div>
                    <span className="text-xs font-semibold text-[#16422C] block">
                      {isAtVenuePlan ? (fullyPaid ? t('userExtra.booking.paidAtVenueStatus') : t('userExtra.booking.directAtVenueStatus'))
                        : issued ? t('userExtra.booking.paidOnlineStatus')
                          : displaysFullPayment ? t('userExtra.booking.payNowFullLabel') : t('userExtra.booking.payNowDepositLabel', { pct: depositPct })}
                    </span>
                    <span className="text-[11px] text-neutral-400">
                      {isAtVenuePlan ? (fullyPaid ? t('userExtra.booking.paidAtVenueSub') : t('userExtra.booking.directAtVenueSub')) : qrProviders.find(({ code }) => code === shownProvider)?.title}
                    </span>
                  </div>
                  <span className="tabular-nums text-2xl font-bold text-[#16422C]">
                    {formatVnd(isAtVenuePlan ? lockedPrice : payableNow)}
                  </span>
                </div>

                <div className="flex justify-between text-xs text-neutral-500">
                  <span>{isAtVenuePlan ? t('userExtra.booking.remainingAtVenueLabel') : t('userExtra.booking.remainingCourtFeeLabel')}</span>
                  <span className="tabular-nums font-semibold text-[#0F172A]">
                    {formatVnd(remainingAtVenue)}
                  </span>
                </div>
              </div>}

              {paymentError && (
                <div className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700">
                  {paymentError}
                </div>
              )}

              <div className="mt-6 space-y-2.5">
                {isHoldExpired && !issued && state !== 'PENDING' && state !== 'REVIEW_REQUIRED' && !cancelResult && (
                  <ActionButton variant="ink" size="lg" fullWidth onClick={onResetFlow}>
                    {t('userExtra.booking.holdExpiredResetBtn')}
                  </ActionButton>
                )}

                {!isHoldExpired && !matchingHold && !issued && state !== 'PENDING' && state !== 'REVIEW_REQUIRED' && (
                  <ActionButton
                    variant="ink"
                    size="lg"
                    fullWidth
                    disabled={busyStep === 'HOLD' || !activeListing || !activeQuote}
                    onClick={() => {
                      setPaymentError(null);
                      void onHoldSlot().catch(error => setPaymentError(error instanceof Error ? error.message : t('userExtra.booking.holdErrorDefault')));
                    }}
                  >
                    {busyStep === 'HOLD'
                      ? t('userExtra.booking.holdingSlotBtn')
                      : isAtVenuePlan ? t('userExtra.booking.holdSlotDirectBtn') : t('userExtra.booking.holdSlotOnlineBtn')}
                  </ActionButton>
                )}

                {!contactVerified && matchingHold && !isHoldExpired && (canStartPayment || canConfirmAtVenue) && (
                  <button type="button" onClick={() => document.getElementById('checkout-contact-verification')?.scrollIntoView({ behavior: 'smooth', block: 'center' })}
                    className="w-full rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2.5 text-left text-xs font-medium text-amber-900">
                    {t('userExtra.booking.verifyEmailPrompt')}
                  </button>
                )}

                {!escrowRulesAccepted && matchingHold && !isHoldExpired && (canStartPayment || canConfirmAtVenue) && (
                  <button
                    type="button"
                    onClick={() => document.getElementById('escrow-rules-confirm')?.scrollIntoView({ behavior: 'smooth', block: 'center' })}
                    className="w-full rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2.5 text-left text-xs font-medium text-amber-900 hover:bg-amber-100/70 transition"
                  >
                    {t('userExtra.booking.acceptRulesPromptBefore')} <strong>{isAtVenuePlan ? t('userExtra.booking.acceptRulesPromptAtVenue') : t('userExtra.booking.acceptRulesPromptOnline')}</strong> {t('userExtra.booking.acceptRulesPromptAfter')}
                  </button>
                )}

                {canConfirmAtVenue && !sagaBlocksNewCharge && (
                  <ActionButton variant="forest" size="lg" fullWidth disabled={paymentBusy || !escrowRulesAccepted || !contactVerified} onClick={validateAndSubmitPayment}>
                    {paymentBusy ? t('userExtra.booking.confirmAtVenueBusy') : t('userExtra.booking.confirmAtVenueBtn', { amount: formatVnd(lockedPrice) })}
                  </ActionButton>
                )}
                {canStartPayment && !sagaBlocksNewCharge && (
                  <ActionButton variant="forest" size="lg" fullWidth disabled={paymentBusy || !escrowRulesAccepted || !contactVerified} onClick={validateAndSubmitPayment}>
                    {paymentBusy
                      ? t('userExtra.booking.startPayBusy')
                      : t('userExtra.booking.createQrBtn', { amount: formatVnd(payableNow) })}
                  </ActionButton>
                )}
                {trackedReservation && !cancelResult && (
                  <ActionButton variant="outline" size="sm" onClick={() => setStatusRequest(value => value + 1)}>
                    {t('userExtra.booking.checkStatusBtn')}
                  </ActionButton>
                )}
              </div>

              {!cancelResult && issued && currentPayment?.reservationStatus === 'CONFIRMED'
                && currentPayment.remainingAtVenue > 0 && trackedReservation && (
                  <CustomerBalancePayment key={trackedReservation} reservationId={trackedReservation} />
                )}

              {!cancelResult && currentPayment?.saga && (
                <PaymentSagaNotice status={currentPayment.saga} lang={i18n.language.startsWith('en') ? 'en' : 'vi'}
                  onRefresh={() => setStatusRequest(value => value + 1)} />
              )}
              {activePaymentQr && currentPayment?.requestedAmount != null && currentPayment.providerReference && !cancelResult && (
                <div className="space-y-2.5">
                  <CheckoutPaymentQr
                    qr={activePaymentQr}
                    paymentUrl={currentPayment.paymentUrl}
                    provider={currentPayment.provider}
                    amount={currentPayment.requestedAmount}
                    reference={currentPayment.providerReference}
                  />
                </div>
              )}

              {trackedReservation && !cancelResult && (
                <div className={`mt-4 rounded-2xl border p-4 text-sm ${fullyPaid
                  ? 'border-[#B8DCD0] bg-[#EDF8F3] text-[#16422C]' : 'border-neutral-200'}`} role="status">
                  <p className="font-semibold">{fullyPaid ? t('userExtra.booking.fullyPaidStatus')
                    : state ? stateMessage(state) : t('userExtra.booking.checkingPaymentStatus')}</p>
                  {state === 'VERIFIED' && currentPayment && (
                    <>
                      <p>{t('userExtra.booking.onlineCollectedAndRemaining', { paid: formatVnd(currentPayment.paidAmount), remaining: formatVnd(currentPayment.remainingAtVenue) })}</p>
                      <p className="mt-1 text-xs text-neutral-600">{t('userExtra.booking.transactionRefPrefix', { ref: currentPayment.providerReference })}</p>
                    </>
                  )}
                  {state === 'NO_DEPOSIT' && currentPayment && (
                    <p className="mt-1 text-xs">{t('userExtra.booking.onlineCollectedAndRemaining', { paid: formatVnd(currentPayment.paidAmount), remaining: formatVnd(currentPayment.remainingAtVenue) })}{fullyPaid ? '.' : ` ${t('userExtra.booking.onArrivalSuffix')}`}</p>
                  )}
                  {(currentPayment?.paidAtVenue ?? 0) > 0 && (
                    <p className="mt-1 text-xs">{t('userExtra.booking.paidAtVenueAndLocked', { paid: formatVnd(currentPayment!.paidAtVenue!), locked: formatVnd(lockedPrice) })}</p>
                  )}
                  {state === 'PENDING' && !activePaymentQr && !paymentBusy && (
                    <p className="mt-1 text-xs text-neutral-600">
                      {t('userExtra.booking.qrNotAvailableHint')}
                    </p>
                  )}
                  {state === 'REVIEW_REQUIRED' && <p>{t('userExtra.booking.transactionRefPrefix', { ref: currentPayment?.providerReference })}</p>}
                  {statusError && <p className="mt-2 text-xs text-rose-700">{statusError}</p>}
                </div>
              )}

              {cancelResult && (
                <div className="mt-4 rounded-2xl bg-amber-50 border border-amber-200 p-4 text-xs text-amber-950">
                  <strong>{t('userExtra.booking.cancelledTitle')}</strong> {t('userExtra.booking.cancelledPolicyRefund')}{' '}
                  <strong className="tabular-nums">{formatVnd(cancelResult.refundAmount)}</strong> (
                  {cancelResult.appliedRefundPercent}%) • {t('userExtra.booking.cancelledForfeitLabel')}{' '}
                  <strong className="tabular-nums">{formatVnd(cancelResult.forfeitedAmount)}</strong>.
                  {cancelResult.refundAmount > 0 && (
                    <p className="mt-2" role="status">{state === 'REFUNDED'
                      ? stateMessage('REFUNDED') : stateMessage('REFUND_PENDING')}</p>
                  )}
                </div>
              )}
            </div>

            <section className="rounded-[26px] border border-neutral-200 bg-white p-5 shadow-xs space-y-3" aria-labelledby="my-tickets-title">
              <div className="flex items-center justify-between gap-2">
                <h4 id="my-tickets-title" className="text-base font-semibold text-[#0F172A]">{t('userExtra.booking.issuedTicketTitle')}</h4>
                {issued && (
                  <button
                    type="button"
                    onClick={() => {
                      if (trackingKey) window.sessionStorage.removeItem(trackingKey);
                      setRememberedReservation(null);
                      setPaymentStatus(null);
                      onResetFlow();
                    }}
                    className="rounded-full bg-[#E7F7D4] px-3 py-1 text-[11px] font-bold text-[#16422C] hover:bg-[#16422C] hover:text-white transition cursor-pointer"
                  >
                    {t('userExtra.booking.bookNewSlotBtn')}
                  </button>
                )}
              </div>
              {ticketError && !cancelResult ? (
                <div className="space-y-2">
                  <p role="alert" className="text-sm text-rose-700">{ticketError}</p>
                  <ActionButton variant="outline" size="sm" onClick={() => setStatusRequest(value => value + 1)}>
                    {t('userExtra.booking.reloadTicketBtn')}
                  </ActionButton>
                </div>
              ) : activeTicket && !cancelResult && (() => {
                const passDisplay = resolveTicketPassDisplay(
                  activeTicket.checkinMode ?? activeListing?.checkinMode,
                  activeTicket.qrToken,
                  activeTicket.checkinPinCode,
                  activeTicket.rentalMode ?? activeListing?.rentalMode
                );
                return passDisplay.showQr || passDisplay.showPin;
              })() ? (() => {
                const passDisplay = resolveTicketPassDisplay(
                  activeTicket.checkinMode ?? activeListing?.checkinMode,
                  activeTicket.qrToken,
                  activeTicket.checkinPinCode,
                  activeTicket.rentalMode ?? activeListing?.rentalMode
                );
                return (
                <article className="space-y-3 rounded-xl border border-[#16422C]/20 bg-[#F4F8F4] p-4 text-sm">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="font-semibold text-[#16422C]">{t('userExtra.booking.pickupTicketTitle', { unit: activeTicket.unitNumber })}</p>
                    <span className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold border ${
                      passDisplay.isMeteredQr
                        ? 'bg-[#E7F7D4] text-[#16422C] border-[#16422C]/25'
                        : 'bg-white text-[#16422C] border-[#16422C]/20'
                    }`}>
                      {passDisplay.isMeteredQr
                        ? t('courtDetail.meteredQrBadge')
                        : passDisplay.mode === 'QR_AND_PIN'
                          ? t('courtDetail.checkinBoth')
                          : passDisplay.mode === 'PIN_COUNTER'
                            ? t('courtDetail.checkinPin')
                            : t('courtDetail.checkinQr')}
                    </span>
                  </div>
                  {passDisplay.showQr && activeTicket.qrToken && (
                    <div className="inline-block rounded-2xl border border-[#DCE7DE] bg-white p-3 shadow-2xs">
                      <QRCodeSVG value={activeTicket.qrToken} size={196} marginSize={2} title={t('userExtra.booking.qrTicketTitle')} />
                    </div>
                  )}
                  {passDisplay.isMeteredQr && (
                    <div className="space-y-1.5 rounded-xl border border-[#CBE0D2] bg-white px-3.5 py-2.5 text-xs text-neutral-700">
                      <p className="font-semibold text-[#16422C]">1. {t('courtDetail.meteredQrStep1')}</p>
                      <p className="font-semibold text-[#0E4F7E]">2. {t('courtDetail.meteredQrStep2')}</p>
                      {(activeTicket.meteredBillingIncrementMinutes ?? activeListing?.meteredBillingIncrementMinutes) &&
                        (activeTicket.meteredMinimumBillableMinutes ?? activeListing?.meteredMinimumBillableMinutes) && (
                          <p className="text-[11px] text-neutral-500">
                            {t('courtDetail.meteredQrRule', {
                              inc: activeTicket.meteredBillingIncrementMinutes ?? activeListing?.meteredBillingIncrementMinutes,
                              min: activeTicket.meteredMinimumBillableMinutes ?? activeListing?.meteredMinimumBillableMinutes,
                            })}
                          </p>
                        )}
                    </div>
                  )}
                  {passDisplay.showPin && activeTicket.checkinPinCode && (
                    <div className="flex flex-wrap items-center gap-2 rounded-xl border border-[#DCE7DE] bg-white px-3.5 py-2.5">
                      <span className="text-xs font-medium text-neutral-600">{t('userExtra.booking.checkinPinLabel')}</span>
                      <strong className="select-all font-mono text-lg font-bold tracking-widest text-[#16422C]">{activeTicket.checkinPinCode}</strong>
                    </div>
                  )}
                  {activeTicket.contactEmail && (
                    <ActionButton variant="outline" size="sm" disabled={sendingEmail}
                      onClick={() => void handleSendQrEmailNow(activeTicket.reservationId, activeTicket.contactEmail ?? '')}>
                      {t('userExtra.booking.resendEmailBtn')}
                    </ActionButton>
                  )}
                  {resendEmailStatus && <p role="status" className="text-xs text-neutral-700">{resendEmailStatus}</p>}
                </article>
                );
              })() : (
                <p className="text-xs leading-relaxed text-neutral-600">
                  {t('userExtra.booking.ticketPlaceholderBefore')} <strong>{t('userExtra.booking.ticketPlaceholderStrong')}</strong> {t('userExtra.booking.ticketPlaceholderAfter')}
                </p>
              )}
            </section>
          </div>
        </div>
      </div>
    </section>
  );
};
