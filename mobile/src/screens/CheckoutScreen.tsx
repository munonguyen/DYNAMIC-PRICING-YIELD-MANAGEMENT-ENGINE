import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Linking,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useTranslation } from 'react-i18next';
import { SafeAreaView } from 'react-native-safe-area-context';
import type {
  AccountProfile,
  AuthSession,
  BookingPaymentStatus,
  CancelBookingResult,
  CheckoutProvider,
  CourtFloorUnit,
  HoldSlotResult,
  MyTicketRecord,
  PriceQuote,
  PublishedListing,
  VerifiedCheckoutContact,
} from '@/types/domain';
import { mobileApiClient } from '@/services/apiClient';
import { PulseDot, triggerHaptic } from '@/components/common/MotionPrimitives';
import { COLORS, RADII, SHADOWS, SPACING, TYPOGRAPHY } from '@/theme';
import { formatSlotWindow, formatVnd } from '@/utils/formatters';
import { resolveTicketPassDisplay } from '@/utils/checkinMode';
import {
  detectPhoneCountry,
  normalizeE164Phone,
  PHONE_COUNTRIES,
  validateCheckoutFullName,
} from '@/utils/contactValidation';
import { PrimaryButton } from '@/components/common/PrimaryButton';
import { PhoneChannelChoice, usePhoneChannels, usePhoneCooldown, type PhoneDeliveryChannel } from '@/components/eotp/PhoneChannelChoice';
import { QrMatrixView } from '@/components/common/QrMatrixView';

interface CheckoutScreenProps {
  listing: PublishedListing;
  quote: PriceQuote | null;
  selectedUnit: CourtFloorUnit | null;
  session: AuthSession | null;
  holdResult: HoldSlotResult | null;
  onHoldCreated: (hold: HoldSlotResult) => void;
  onOpenLogin: () => void;
  onOpenProfileVerification: () => void;
  onBookingStateChanged?: () => void;
  onOpenScheduleTickets: () => void;
  onBack: () => void;
}

type CheckoutPlanChoice = 'DEPOSIT' | 'FULL' | 'DIRECT';

export const CheckoutScreen: React.FC<CheckoutScreenProps> = ({
  listing,
  quote,
  selectedUnit,
  session,
  holdResult,
  onHoldCreated,
  onOpenLogin,
  onOpenProfileVerification,
  onBookingStateChanged,
  onOpenScheduleTickets,
  onBack,
}) => {
  const { t, i18n } = useTranslation();
  const [providers, setProviders] = useState<CheckoutProvider[]>([]);
  const [selectedProvider, setSelectedProvider] = useState<CheckoutProvider | null>(null);
  const [providerState, setProviderState] = useState<'LOADING' | 'READY' | 'ERROR'>('LOADING');
  const [providerRevision, setProviderRevision] = useState(0);

  const [paymentMode, setPaymentMode] = useState<CheckoutPlanChoice>('DEPOSIT');
  const [customerName, setCustomerName] = useState(session?.fullName ?? '');
  const [phoneCountry, setPhoneCountry] = useState('VN');
  const [showCountryList, setShowCountryList] = useState(false);
  const [customerPhone, setCustomerPhone] = useState('');
  const [customerEmail, setCustomerEmail] = useState(session?.email ?? '');
  const [verifiedProfileEmail, setVerifiedProfileEmail] = useState<{
    email: string;
    verified: boolean;
    phone: string | null;
    phoneVerified: boolean;
  } | null>(null);
  const [checkoutProof, setCheckoutProof] = useState<VerifiedCheckoutContact | null>(null);
  const [otpChallengeId, setOtpChallengeId] = useState<string | null>(null);
  const [otpCode, setOtpCode] = useState('');
  const [otpBusy, setOtpBusy] = useState(false);
  const [deliveryChannel, setDeliveryChannel] = useState<PhoneDeliveryChannel>('sms');
  const phoneChannels = usePhoneChannels(session?.userId);
  const phoneCooldown = usePhoneCooldown();
  const zaloAvailable = phoneChannels.zalo && phoneCountry === 'VN';
  const otpEpoch = useRef(0);
  useEffect(() => {
    otpEpoch.current += 1; setOtpChallengeId(null); setOtpCode(''); setOtpBusy(false);
    setNotice(null); setError(null);
    return () => { otpEpoch.current += 1; };
  }, [session?.userId, holdResult?.reservationId, customerPhone, phoneCountry, deliveryChannel]);

  const contactEdited = useRef({ name: false, phone: false, email: false });
  const [needVat, setNeedVat] = useState(false);
  const [escrowRulesAccepted, setEscrowRulesAccepted] = useState(false);
  const [vatCompany, setVatCompany] = useState('');
  const [vatTaxCode, setVatTaxCode] = useState('');
  const [bookingNote, setBookingNote] = useState('');

  const [paymentStatus, setPaymentStatus] = useState<BookingPaymentStatus | null>(null);
  const [statusUncertain, setStatusUncertain] = useState(false);
  const paymentRequest = useRef({ epoch: 0, active: false });
  const notifiedConfirmedRef = useRef<string | null>(null);
  const [ticket, setTicket] = useState<MyTicketRecord | null>(null);
  const [cancelResult, setCancelResult] = useState<CancelBookingResult | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Live Hold Remaining Countdown
  const [holdRemainingSec, setHoldRemainingSec] = useState<number>(0);
  useEffect(() => {
    if (!holdResult?.holdExpiresAt) {
      setHoldRemainingSec(0);
      return;
    }
    const tick = () => {
      const rem = Math.max(0, Math.ceil((Date.parse(holdResult.holdExpiresAt) - Date.now()) / 1000));
      setHoldRemainingSec(rem);
    };
    tick();
    const t = setInterval(tick, 1000);
    return () => clearInterval(t);
  }, [holdResult?.holdExpiresAt]);

  const holdClockLabel = useMemo(() => {
    const mm = String(Math.floor(holdRemainingSec / 60)).padStart(2, '0');
    const ss = String(holdRemainingSec % 60).padStart(2, '0');
    return `${mm}:${ss}`;
  }, [holdRemainingSec]);

  useEffect(() => {
    if (!session) {
      setVerifiedProfileEmail(null);
      return;
    }
    let active = true;
    void mobileApiClient
      .getAccountProfile()
      .then((profile: AccountProfile) => {
        if (!active) return;
        setVerifiedProfileEmail({ email: profile.email, verified: profile.emailVerified, phone: profile.phone, phoneVerified: profile.phoneVerified });
        if (!contactEdited.current.name) {
          setCustomerName(`${profile.firstName} ${profile.lastName}`.trim() || session.fullName);
        }
        if (!contactEdited.current.phone && profile.phone) {
          setCustomerPhone(profile.phone);
          setPhoneCountry(detectPhoneCountry(profile.phone));
        }
        if (!contactEdited.current.email) {
          setCustomerEmail(profile.email);
        }
      })
      .catch(() => {
        if (active) setVerifiedProfileEmail(null);
      });
    return () => {
      active = false;
    };
  }, [session]);

  useEffect(() => {
    if (!holdResult?.reservationId || !session) {
      setCheckoutProof(null);
      return;
    }
    let active = true;
    void mobileApiClient
      .getCheckoutContactVerification(holdResult.reservationId)
      .then((proof) => {
        if (active) setCheckoutProof(proof);
      })
      .catch(() => {
        if (active) setCheckoutProof(null);
      });
    return () => {
      active = false;
    };
  }, [holdResult?.reservationId, session]);

  useEffect(() => {
    let active = true;
    setProviderState('LOADING');
    void mobileApiClient
      .getCheckoutProviders(listing.groupId)
      .then((list) => {
        if (!active) return;
        const supported = list.filter((provider) => provider === 'PAYOS');
        setProviders(supported);
        setSelectedProvider(supported.includes('PAYOS') ? 'PAYOS' : null);
        setProviderState('READY');
      })
      .catch(() => {
        if (!active) return;
        setProviders([]);
        setSelectedProvider(null);
        setProviderState('ERROR');
      });
    return () => {
      active = false;
    };
  }, [providerRevision, listing.groupId]);

  useEffect(() => {
    if (!holdResult || !session) return;
    let active = true;
    let pending = false;
    let loadedTicket = false;
    const poll = async () => {
      if (pending || paymentRequest.current.active) return;
      const epoch = paymentRequest.current.epoch;
      pending = true;
      try {
        const status = await mobileApiClient.getBookingPaymentStatus(holdResult.reservationId);
        if (!active || epoch !== paymentRequest.current.epoch) return;
        setPaymentStatus(status);
        setStatusUncertain(false);
        if (
          !loadedTicket &&
          (status.paymentStatus === 'VERIFIED' || status.paymentStatus === 'NO_DEPOSIT')
        ) {
          const rows = await mobileApiClient.getMyTickets(0, 1, holdResult.reservationId);
          const found = rows.find((t) => t.reservationId === holdResult.reservationId) ?? null;
          if (active && found) {
            setTicket(found);
            loadedTicket = true;
          }
          if (notifiedConfirmedRef.current !== holdResult.reservationId) {
            notifiedConfirmedRef.current = holdResult.reservationId;
            onBookingStateChanged?.();
          }
        }
      } catch {
        // retry on next tick
      } finally {
        pending = false;
      }
    };
    void poll();
    const timer = setInterval(() => void poll(), 3000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [holdResult, session, onBookingStateChanged]);

  const currentPayment =
    paymentStatus?.reservationId === holdResult?.reservationId ? paymentStatus : null;
  const effectivePrice =
    currentPayment?.lockedPrice ?? holdResult?.lockedPrice ?? quote?.currentPrice ?? listing.basePrice;
  const depositAmount =
    holdResult?.depositAmount ?? Math.floor((effectivePrice * listing.depositPercent) / 100);
  const depositPctDisplay =
    effectivePrice > 0 ? Math.round((depositAmount / effectivePrice) * 100) : listing.depositPercent;

  // Snapshot policy takes precedence over current listing config
  const effectivePolicy =
    holdResult?.balancePaymentMode ?? listing.balancePaymentMode ?? 'AT_VENUE';
  const requiresFull = effectivePolicy === 'FULL_PREPAY';
  const allowsDirectOption =
    (effectivePolicy === 'DIRECT_OPTIONAL' ||
      (depositAmount === 0 &&
        effectivePolicy !== 'ONLINE_REQUIRED' &&
        effectivePolicy !== 'FULL_PREPAY')) &&
    (!currentPayment || currentPayment.paymentStatus === 'NOT_STARTED');

  useEffect(() => {
    if (requiresFull) {
      setPaymentMode('FULL');
    } else if (depositAmount === 0 && allowsDirectOption) {
      setPaymentMode('DIRECT');
    } else if (paymentMode === 'DIRECT' && !allowsDirectOption) {
      setPaymentMode(depositAmount > 0 ? 'DEPOSIT' : 'FULL');
    }
  }, [requiresFull, depositAmount, allowsDirectOption]);

  const onlinePayableAmount =
    requiresFull || paymentMode === 'FULL' || depositAmount === 0 ? effectivePrice : depositAmount;

  const profileEmailMatches = Boolean(
    verifiedProfileEmail?.verified && Boolean(verifiedProfileEmail.email.trim())
  );
  const checkoutPhone = normalizeE164Phone(customerPhone, phoneCountry);
  const profileContactsVerified = Boolean(profileEmailMatches && verifiedProfileEmail?.phoneVerified && checkoutPhone &&
    checkoutPhone === normalizeE164Phone(verifiedProfileEmail.phone ?? '', phoneCountry));
  const phoneVerifiedForCheckout = profileContactsVerified || Boolean(
    checkoutProof && checkoutProof.channel === 'PHONE' &&
    checkoutProof.reservationId === holdResult?.reservationId && checkoutPhone &&
    checkoutProof.targetValue === checkoutPhone && Date.parse(checkoutProof.validUntil) > Date.now()
  );

  const holdExpired = Boolean(
    holdResult?.holdExpiresAt && Date.parse(holdResult.holdExpiresAt) <= Date.now()
  );
  const canConfigure =
    !holdExpired &&
    !statusUncertain &&
    currentPayment?.reservationStatus === 'HELD' &&
    (currentPayment.paymentStatus === 'NOT_STARTED' || currentPayment.paymentStatus === 'FAILED');
  const canCreateOnlinePayment =
    canConfigure &&
    paymentMode !== 'DIRECT' &&
    providerState === 'READY' &&
    selectedProvider !== null &&
    providers.includes(selectedProvider) &&
    onlinePayableAmount > 0;
  const awaitingGateway =
    !holdExpired &&
    currentPayment?.reservationStatus === 'HELD' &&
    currentPayment.paymentStatus === 'PENDING';
  const pendingQr = awaitingGateway ? currentPayment?.paymentQr : null;
  const paymentUrl = awaitingGateway && /^https:\/\/pay\.payos\.vn\//.test(currentPayment?.paymentUrl ?? '') ? currentPayment?.paymentUrl : null;
  const canHold = Boolean(
    quote &&
      (quote.groupId === listing.groupId || listing.groupId === 'resumed-group') &&
      Date.parse(quote.expiresAt) > Date.now()
  );

  const selectedCountryObj =
    PHONE_COUNTRIES.find((c) => c.iso === phoneCountry) ?? PHONE_COUNTRIES[0];

  const validateAndNormalizeContact = (): {
    name: string;
    e164Phone: string;
    email: string;
  } | null => {
    const nameErr = validateCheckoutFullName(customerName);
    if (nameErr) {
      setError(nameErr);
      return null;
    }
    const e164 = normalizeE164Phone(customerPhone, phoneCountry);
    if (!e164) {
      setError(t('checkout.phoneInvalid', { country: selectedCountryObj.label }));
      return null;
    }
    if (!phoneVerifiedForCheckout) {
      setError(t('checkout.phoneOtpRequired'));
      return null;
    }
    if (needVat && (!vatCompany.trim() || !vatTaxCode.trim())) {
      setError(t('checkout.vatRequired'));
      return null;
    }
    return {
      name: customerName.normalize('NFC').trim().replace(/\s+/g, ' '),
      e164Phone: e164,
      email: profileEmailMatches ? customerEmail.trim().toLowerCase() : '',
    };
  };

  const handleSendCheckoutPhoneOtp = async () => {
    if (!holdResult || otpBusy || phoneCooldown.seconds > 0 || (deliveryChannel === 'zalo' && !zaloAvailable)) return;
    const targetPhone = normalizeE164Phone(customerPhone, phoneCountry);
    if (!targetPhone) {
      setError(t('checkout.phoneInvalid', { country: selectedCountryObj.label }));
      return;
    }
    const epoch = otpEpoch.current; phoneCooldown.start();
    setOtpBusy(true);
    setError(null);
    setNotice(null);
    try {
      const challenge = await mobileApiClient.requestCheckoutContactOtp(
        holdResult.reservationId,
        'PHONE',
        targetPhone,
        phoneCountry,
        deliveryChannel
      );
      if (epoch !== otpEpoch.current) return;
      setOtpChallengeId(challenge.challengeId);
      setNotice(challenge.deliveryMessage);
    } catch (err) {
      if (epoch === otpEpoch.current) setError(err instanceof Error ? err.message : t('checkout.otpSendFailed'));
    } finally {
      if (epoch === otpEpoch.current) setOtpBusy(false);
    }
  };

  const handleVerifyCheckoutPhoneOtp = async () => {
    if (!holdResult || otpBusy || !otpChallengeId || !otpCode.trim()) return;
    const epoch = otpEpoch.current;
    setOtpBusy(true);
    setError(null);
    try {
      const verified = await mobileApiClient.verifyCheckoutContactOtp(
        holdResult.reservationId,
        otpChallengeId,
        otpCode.trim()
      );
      if (epoch !== otpEpoch.current) return;
      setCheckoutProof(verified);
      setOtpChallengeId(null);
      setOtpCode('');
      setNotice(t('checkout.otpVerifySuccess'));
    } catch (err) {
      if (epoch === otpEpoch.current) setError(err instanceof Error ? err.message : t('checkout.otpVerifyFailed'));
    } finally {
      if (epoch === otpEpoch.current) setOtpBusy(false);
    }
  };

  const handleHoldSlot = async () => {
    if (!session) {
      onOpenLogin();
      return;
    }
    if (!quote || !canHold) {
      setError(t('checkout.quoteExpired'));
      return;
    }
    setBusy('HOLD');
    setError(null);
    setNotice(null);
    try {
      const held = await mobileApiClient.holdCourtSlot({
        groupId: listing.groupId,
        slotStart: quote.slotStart,
        durationSlots: quote.durationSlots ?? 1,
        userId: session.userId,
        priceLockToken: quote.priceLockToken,
        idempotencyKey: `idem-${quote.tokenJti}`,
        unitId: selectedUnit?.id,
      });
      onHoldCreated(held);
      setNotice(t('checkout.holdSuccess', { unit: held.unitNumber }));
    } catch (err) {
      setError(err instanceof Error ? err.message : t('checkout.holdFailed'));
    } finally {
      setBusy(null);
    }
  };

  const handleDirectBooking = async () => {
    if (!holdResult || busy || !canConfigure) return;
    if (!escrowRulesAccepted) {
      setError(t('checkout.termsRequired'));
      return;
    }
    const validContact = validateAndNormalizeContact();
    if (!validContact) return;

    setBusy('DIRECT');
    setError(null);
    setNotice(null);
    try {
      await mobileApiClient.confirmPayAtVenue(holdResult.reservationId, {
        customerName: validContact.name,
        customerPhone: validContact.e164Phone,
        customerEmail: validContact.email,
        needVatInvoice: needVat,
        vatCompanyName: needVat ? vatCompany.trim() || undefined : undefined,
        vatTaxCode: needVat ? vatTaxCode.trim() || undefined : undefined,
        bookingNote: bookingNote.trim() || undefined,
      });
      const updatedStatus = await mobileApiClient.getBookingPaymentStatus(holdResult.reservationId);
      setPaymentStatus(updatedStatus);
      onBookingStateChanged?.();
    } catch (err) {
      setError(
        err instanceof Error
          ? t('checkout.directFailedSuffix', { msg: err.message })
          : t('checkout.directFailed')
      );
    } finally {
      setBusy(null);
    }
  };

  const handleCreatePayment = async () => {
    if (
      !holdResult ||
      !canCreateOnlinePayment ||
      !selectedProvider ||
      busy ||
      paymentRequest.current.active
    ) {
      return;
    }
    if (!escrowRulesAccepted) {
      setError(t('checkout.termsRequiredPay'));
      return;
    }
    const validContact = validateAndNormalizeContact();
    if (!validContact) return;

    paymentRequest.current.active = true;
    paymentRequest.current.epoch += 1;
    setBusy('PAY');
    setStatusUncertain(true);
    setError(null);
    setNotice(null);
    try {
      const payload = {
        reservationId: holdResult.reservationId,
        amount: onlinePayableAmount,
        customerName: validContact.name,
        customerPhone: validContact.e164Phone,
        customerEmail: validContact.email,
        needVatInvoice: needVat,
        vatCompanyName: needVat ? vatCompany.trim() || undefined : undefined,
        vatTaxCode: needVat ? vatTaxCode.trim() || undefined : undefined,
        bookingNote: bookingNote.trim() || undefined,
      };
      await mobileApiClient.createPayOsPayment(payload);
      setNotice(t('checkout.vietqrCreated'));
    } catch (err) {
      setError(err instanceof Error ? err.message : t('checkout.paymentCreateFailed'));
    } finally {
      try {
        const status = await mobileApiClient.getBookingPaymentStatus(holdResult.reservationId);
        setPaymentStatus(status);
        setStatusUncertain(false);
      } catch {
        // polling will reconcile
      } finally {
        paymentRequest.current.active = false;
        setBusy(null);
      }
    }
  };

  const handleResendEmail = async () => {
    if (!holdResult || !customerEmail.trim()) return;
    setBusy('EMAIL');
    try {
      const res = await mobileApiClient.resendQrEmail(
        holdResult.reservationId,
        customerEmail.trim()
      );
      setNotice(res.detailMessage);
    } catch (err) {
      setError(err instanceof Error ? err.message : t('checkout.resendEmailFailed'));
    } finally {
      setBusy(null);
    }
  };

  const handleCancel = async () => {
    if (!holdResult) return;
    setBusy('CANCEL');
    setError(null);
    try {
      const res = await mobileApiClient.cancelBooking(holdResult.reservationId);
      setCancelResult(res);
      onBookingStateChanged?.();
      setNotice(
        t('checkout.cancelSuccess', {
          amount: formatVnd(res.refundAmount),
          pct: res.appliedRefundPercent,
        })
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : t('checkout.cancelFailed'));
    } finally {
      setBusy(null);
    }
  };

  const qrString = pendingQr?.payload || null;
  const isConfirmed =
    currentPayment?.paymentStatus === 'VERIFIED' || currentPayment?.paymentStatus === 'NO_DEPOSIT';

  return (
    <SafeAreaView style={styles.root} edges={['top', 'bottom']}>
      {/* Top Bar */}
      <View style={styles.topBar}>
        <Pressable onPress={onBack} style={styles.backCircle} hitSlop={8}>
          <Ionicons name="arrow-back" size={18} color={COLORS.ink} />
        </Pressable>
        <Text style={styles.topTitle}>{t('checkout.topTitle')}</Text>
        {holdResult && !isConfirmed && !cancelResult ? (
          <View style={[styles.timerPill, holdExpired && styles.timerPillExpired]}>
            <Ionicons
              name="timer-outline"
              size={13}
              color={holdExpired ? COLORS.danger : COLORS.forest}
            />
            <Text style={[styles.timerPillText, holdExpired && { color: COLORS.danger }]}>
              {holdExpired ? t('checkout.expired') : holdClockLabel}
            </Text>
          </View>
        ) : (
          <View style={{ width: 64 }} />
        )}
      </View>

      <ScrollView
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        {/* Order Summary Hero */}
        <LinearGradient
          colors={['#15402B', '#0A2116']}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={styles.summaryCard}
        >
          <View style={styles.summaryTopRow}>
            <Text style={styles.summaryTag}>
              {listing.sportName} • {t('checkout.durationSlots', { count: quote?.durationSlots ?? holdResult?.durationSlots ?? 1 })}
            </Text>
            <Text style={styles.summaryVenue}>{listing.venueName}</Text>
          </View>
          <Text style={styles.summaryTitle}>{listing.groupName}</Text>
          <Text style={styles.summarySub}>
            {quote
              ? formatSlotWindow(quote.slotStart, quote.slotEnd)
              : holdResult
                ? formatSlotWindow(holdResult.slotStart, holdResult.slotEnd)
                : t('checkout.noSlot')}
            {holdResult
              ? t('checkout.unitDot', { unit: holdResult.unitNumber })
              : selectedUnit
                ? t('checkout.estUnitDot', { unit: selectedUnit.unitNumber })
                : ''}
          </Text>
          <View style={styles.summaryPriceRow}>
            <Text style={styles.summaryPriceLabel}>{t('checkout.lockedRateLabel')}</Text>
            <Text style={styles.summaryPriceValue}>{formatVnd(effectivePrice)}</Text>
          </View>
        </LinearGradient>

        {notice ? (
          <View style={styles.noticeBox}>
            <Ionicons name="checkmark-circle" size={16} color={COLORS.forest} />
            <Text style={styles.noticeText}>{notice}</Text>
          </View>
        ) : null}
        {error ? (
          <View style={styles.errorBox}>
            <Ionicons name="alert-circle" size={16} color={COLORS.danger} />
            <Text style={styles.errorText}>{error}</Text>
          </View>
        ) : null}

        {!session ? (
          <View style={styles.card}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <Ionicons name="lock-closed" size={18} color={COLORS.forest} />
              <Text style={styles.cardTitle}>{t('checkout.loginTitle')}</Text>
            </View>
            <Text style={styles.mutedText}>
              {t('checkout.loginBody')}
            </Text>
            <PrimaryButton
              label={t('checkout.loginBtn')}
              icon="log-in-outline"
              onPress={onOpenLogin}
              variant="forest"
            />
          </View>
        ) : !holdResult ? (
          <View style={styles.card}>
            <Text style={styles.cardTitle}>{t('checkout.step1Title')}</Text>
            <Text style={styles.mutedText}>
              {t('checkout.step1Body', {
                target: selectedUnit
                  ? t('checkout.step1SelectedCourt', { unit: selectedUnit.unitNumber })
                  : t('checkout.step1BestCourt'),
                price: formatVnd(effectivePrice),
              })}
            </Text>
            {!canHold ? (
              <Text style={styles.errorInline}>
                {t('checkout.quoteExpiredNotice')}
              </Text>
            ) : null}
            <PrimaryButton
              label={busy === 'HOLD' ? t('checkout.holdingBtn') : t('checkout.holdBtn', { price: formatVnd(effectivePrice) })}
              trailingIcon="arrow-forward"
              onPress={() => void handleHoldSlot()}
              variant="coral"
              disabled={busy !== null || !canHold}
            />
          </View>
        ) : cancelResult ? (
          <View style={styles.card}>
            <Text style={styles.cardTitle}>{t('checkout.cancelledTitle')}</Text>
            <Text style={styles.mutedText}>
              {t('checkout.cancelledBody', {
                refund: formatVnd(cancelResult.refundAmount),
                pct: cancelResult.appliedRefundPercent,
                retained: formatVnd(cancelResult.forfeitedAmount),
              })}
            </Text>
            <PrimaryButton
              label={t('checkout.openMySchedule')}
              onPress={onOpenScheduleTickets}
              variant="forest"
            />
          </View>
        ) : isConfirmed ? (
          <View style={styles.card}>
            <View style={styles.confirmedRow}>
              <Text style={styles.confirmedBadge}>{t('checkout.confirmedBadge')}</Text>
              <Text style={styles.orderIdText}>#{holdResult.reservationId.slice(0, 8)}</Text>
            </View>

            <Text style={styles.cardTitle}>
              {t('checkout.courtGroupLine', {
                unit: ticket?.unitNumber || holdResult.unitNumber,
                group: listing.groupName,
              })}
            </Text>

            {(() => {
              const passDisplay = resolveTicketPassDisplay(
                ticket?.checkinMode ?? listing.checkinMode,
                ticket?.qrToken,
                ticket?.checkinPinCode,
                ticket?.rentalMode
              );
              return (
                <>
                  {passDisplay.isMeteredQr ? (
                    <View style={styles.pinBox}>
                      <Text style={styles.pinLabel}>{t('checkout.meteredQrBadge')}</Text>
                    </View>
                  ) : null}
                  {passDisplay.showQr && ticket?.qrToken ? (
                    <QrMatrixView
                      value={ticket.qrToken}
                      size={204}
                      caption={passDisplay.isMeteredQr ? t('checkout.meteredQrCaption') : t('checkout.qrCaption')}
                    />
                  ) : null}

                  {passDisplay.showPin && ticket?.checkinPinCode ? (
                    <View style={styles.pinBox}>
                      <Text style={styles.pinLabel}>{t('checkout.pinLabel')}</Text>
                      <Text style={styles.pinValue}>{ticket.checkinPinCode}</Text>
                    </View>
                  ) : null}
                </>
              );
            })()}

            {/* Separate Accounting Facts: Rental vs Online Collected vs Venue Remaining */}
            <View style={styles.accountingGrid}>
              <View style={styles.accountingRow}>
                <Text style={styles.accountingLabel}>{t('checkout.lockedRateLabel')}</Text>
                <Text style={styles.accountingVal}>{formatVnd(effectivePrice)}</Text>
              </View>
              <View style={styles.accountingRow}>
                <Text style={styles.accountingLabel}>{t('checkout.paidOnlineLabel')}</Text>
                <Text style={[styles.accountingVal, { color: COLORS.success }]}>
                  {formatVnd(currentPayment?.paidAmount ?? 0)}
                </Text>
              </View>
              {(currentPayment?.paidAtVenue ?? 0) > 0 ? (
                <View style={styles.accountingRow}>
                  <Text style={styles.accountingLabel}>{t('checkout.paidAtCounterLabel')}</Text>
                  <Text style={[styles.accountingVal, { color: COLORS.forest }]}>
                    {formatVnd(currentPayment?.paidAtVenue ?? 0)}
                  </Text>
                </View>
              ) : null}
              <View style={styles.accountingRow}>
                <Text style={styles.accountingLabel}>{t('checkout.dueAtVenueLabel')}</Text>
                <Text style={[styles.accountingVal, { color: COLORS.coral }]}>
                  {formatVnd(currentPayment?.remainingAtVenue ?? 0)}
                </Text>
              </View>
            </View>

            {currentPayment?.paymentStatus === 'NO_DEPOSIT' ? (
              <Text style={styles.mutedText}>
                {t('checkout.directConfirmNote', { price: formatVnd(effectivePrice) })}
              </Text>
            ) : null}

            <View style={styles.btnRow}>
              <View style={{ flex: 1 }}>
                <PrimaryButton
                  label={busy === 'EMAIL' ? t('checkout.sendingEmail') : t('checkout.resendEmail')}
                  icon="mail-outline"
                  onPress={() => void handleResendEmail()}
                  variant="outline"
                  compact
                />
              </View>
              <View style={{ flex: 1 }}>
                <PrimaryButton
                  label={t('checkout.myScheduleShort')}
                  icon="qr-code-outline"
                  onPress={onOpenScheduleTickets}
                  variant="forest"
                  compact
                />
              </View>
            </View>

            <PrimaryButton
              label={busy === 'CANCEL' ? t('checkout.cancellingBtn') : t('checkout.cancelPolicyBtn')}
              onPress={() => void handleCancel()}
              variant="danger"
              compact
            />
          </View>
        ) : (
          <>
            {/* Step 2A: Payment Plan Selection */}
            <View style={styles.card}>
              <Text style={styles.cardTitle}>{t('checkout.step2Title')}</Text>

              <View style={styles.planStack}>
                {!requiresFull && depositAmount > 0 ? (
                  <Pressable
                    disabled={!canConfigure || busy !== null}
                    onPress={() => {
                      triggerHaptic('selection');
                      setPaymentMode('DEPOSIT');
                    }}
                    style={[
                      styles.planOption,
                      paymentMode === 'DEPOSIT' && styles.planOptionActive,
                    ]}
                  >
                    <Ionicons
                      name={paymentMode === 'DEPOSIT' ? 'radio-button-on' : 'radio-button-off'}
                      size={18}
                      color={paymentMode === 'DEPOSIT' ? COLORS.forest : COLORS.muted}
                    />
                    <View style={{ flex: 1 }}>
                      <Text style={styles.planTitle}>
                        {t('checkout.depositOptionTitle', { pct: depositPctDisplay, amount: formatVnd(depositAmount) })}
                      </Text>
                      <Text style={styles.planSub}>
                        {t('checkout.depositOptionSub', { amount: formatVnd(Math.max(0, effectivePrice - depositAmount)) })}
                      </Text>
                    </View>
                  </Pressable>
                ) : null}

                <Pressable
                  disabled={!canConfigure || busy !== null}
                  onPress={() => {
                    triggerHaptic('selection');
                    setPaymentMode('FULL');
                  }}
                  style={[styles.planOption, paymentMode === 'FULL' && styles.planOptionActive]}
                >
                  <Ionicons
                    name={paymentMode === 'FULL' ? 'radio-button-on' : 'radio-button-off'}
                    size={18}
                    color={paymentMode === 'FULL' ? COLORS.forest : COLORS.muted}
                  />
                  <View style={{ flex: 1 }}>
                    <Text style={styles.planTitle}>
                      {t('checkout.fullOptionTitle', { amount: formatVnd(effectivePrice) })}
                    </Text>
                    <Text style={styles.planSub}>
                      {t('checkout.fullOptionSub')}
                    </Text>
                  </View>
                </Pressable>

                {allowsDirectOption ? (
                  <Pressable
                    disabled={!canConfigure || busy !== null}
                    onPress={() => {
                      triggerHaptic('selection');
                      setPaymentMode('DIRECT');
                    }}
                    style={[styles.planOption, paymentMode === 'DIRECT' && styles.planOptionActive]}
                  >
                    <Ionicons
                      name={paymentMode === 'DIRECT' ? 'radio-button-on' : 'radio-button-off'}
                      size={18}
                      color={paymentMode === 'DIRECT' ? COLORS.forest : COLORS.muted}
                    />
                    <View style={{ flex: 1 }}>
                      <Text style={styles.planTitle}>
                        {t('checkout.directOptionTitle', { amount: formatVnd(effectivePrice) })}
                      </Text>
                      <Text style={styles.planSub}>
                        {t('checkout.directOptionSub', { amount: formatVnd(effectivePrice) })}
                      </Text>
                    </View>
                  </Pressable>
                ) : null}
              </View>

              {/* Clean 2-Option Payment Method Selector (Synced with Payment Plan) */}
              <View style={{ gap: SPACING.xs + 4, marginTop: 6 }}>
                <Text style={styles.label}>{t('checkout.gatewayLabel')}</Text>
                <View style={styles.methodGrid}>
                  <Pressable
                    disabled={!canConfigure || busy !== null}
                    onPress={() => {
                      triggerHaptic('selection');
                      if (paymentMode === 'DIRECT') {
                        setPaymentMode(!requiresFull && depositAmount > 0 ? 'DEPOSIT' : 'FULL');
                      }
                    }}
                    style={[
                      styles.methodCard,
                      paymentMode !== 'DIRECT' && styles.methodCardActive,
                    ]}
                  >
                    <View style={styles.methodTopRow}>
                      <View style={[styles.methodIconBadge, paymentMode !== 'DIRECT' && styles.methodIconBadgeActive]}>
                        <Ionicons
                          name="qr-code-outline"
                          size={18}
                          color={paymentMode !== 'DIRECT' ? COLORS.white : COLORS.forest}
                        />
                      </View>
                      <View style={styles.methodPill}>
                        <Text style={styles.methodPillText}>{t('checkout.methodTransferBadge')}</Text>
                      </View>
                    </View>
                    <Text style={styles.methodTitle}>{t('checkout.methodTransferTitle')}</Text>
                    <Text style={styles.methodSub}>{t('checkout.methodTransferSub')}</Text>
                  </Pressable>

                  <Pressable
                    disabled={!canConfigure || busy !== null || !allowsDirectOption}
                    onPress={() => {
                      triggerHaptic('selection');
                      if (allowsDirectOption) {
                        setPaymentMode('DIRECT');
                      }
                    }}
                    style={[
                      styles.methodCard,
                      paymentMode === 'DIRECT' && styles.methodCardActive,
                      !allowsDirectOption && { opacity: 0.55 },
                    ]}
                  >
                    <View style={styles.methodTopRow}>
                      <View style={[styles.methodIconBadge, paymentMode === 'DIRECT' && styles.methodIconBadgeActive]}>
                        <Ionicons
                          name="storefront-outline"
                          size={18}
                          color={paymentMode === 'DIRECT' ? COLORS.white : COLORS.forest}
                        />
                      </View>
                      <View style={[styles.methodPill, !allowsDirectOption && { backgroundColor: COLORS.surfaceSoft }]}>
                        <Text style={[styles.methodPillText, !allowsDirectOption && { color: COLORS.muted }]}>
                          {allowsDirectOption ? t('checkout.methodDirectBadge') : t('checkout.methodDirectUnavailableBadge')}
                        </Text>
                      </View>
                    </View>
                    <Text style={styles.methodTitle}>{t('checkout.methodDirectTitle')}</Text>
                    <Text style={styles.methodSub}>
                      {t('checkout.methodDirectSub', { amount: formatVnd(effectivePrice) })}
                    </Text>
                  </Pressable>
                </View>

                {paymentMode !== 'DIRECT' && providerState !== 'READY' ? (
                  <View style={{ gap: 6, marginTop: 2 }}>
                    <Text style={styles.mutedText}>
                      {providerState === 'LOADING'
                        ? t('checkout.loadingProviders')
                        : providerState === 'ERROR'
                          ? t('checkout.loadProvidersFailed')
                          : t('checkout.noProviders')}
                    </Text>
                    {providerState !== 'LOADING' ? (
                      <PrimaryButton
                        label={t('checkout.reloadProviders')}
                        onPress={() => setProviderRevision((v) => v + 1)}
                        variant="outline"
                        compact
                      />
                    ) : null}
                  </View>
                ) : null}
              </View>

              {holdExpired ? (
                <Text style={styles.errorInline}>
                  {t('checkout.holdExpiredNotice')}
                </Text>
              ) : !canConfigure ? (
                <Text style={styles.mutedText}>
                  {statusUncertain || !currentPayment
                    ? t('checkout.syncingPayment')
                    : awaitingGateway
                      ? t('checkout.awaitingGateway')
                      : t('checkout.reconcilingStatus', { status: currentPayment.paymentStatus })}
                </Text>
              ) : null}
            </View>

            {/* Step 2B: Verified Contact Information & OTP */}
            <View style={styles.card}>
              <Text style={styles.cardTitle}>{t('checkout.contactTitle')}</Text>

              <Text style={styles.label}>{t('checkout.fullNameLabel')}</Text>
              <TextInput
                value={customerName}
                onChangeText={(val) => {
                  contactEdited.current.name = true;
                  setCustomerName(val);
                }}
                placeholder={t('checkout.fullNamePlaceholder')}
                placeholderTextColor={COLORS.subtleText}
                style={styles.input}
              />

              <Text style={styles.label}>{t('checkout.phoneLabel')}</Text>
              <View style={styles.phoneUnifiedRow}>
                <Pressable
                  onPress={() => setShowCountryList((v) => !v)}
                  style={styles.countryPrefixBtn}
                >
                  <Text style={styles.countryPrefixText}>
                    {selectedCountryObj.iso} {selectedCountryObj.dial}
                  </Text>
                  <Ionicons name="chevron-down" size={12} color={COLORS.bodyInk} />
                </Pressable>
                <View style={styles.phoneDivider} />
                <TextInput
                  value={customerPhone}
                  onChangeText={(val) => {
                    contactEdited.current.phone = true;
                    setCustomerPhone(val);
                  }}
                  placeholder="901234567"
                  placeholderTextColor={COLORS.subtleText}
                  keyboardType="phone-pad"
                  style={styles.phoneInputBare}
                />
              </View>
              {showCountryList ? (
                <View style={styles.countryDropdown}>
                  {PHONE_COUNTRIES.map((c) => (
                    <Pressable
                      key={c.iso}
                      onPress={() => {
                        setPhoneCountry(c.iso);
                        setShowCountryList(false);
                      }}
                      style={styles.countryOption}
                    >
                      <Text
                        style={[
                          styles.countryOptionText,
                          c.iso === phoneCountry && { color: COLORS.forest, fontWeight: '800' },
                        ]}
                      >
                        {c.label}
                      </Text>
                    </Pressable>
                  ))}
                </View>
              ) : null}

              <Text style={styles.label}>{t('checkout.emailLabel')}</Text>
              <TextInput value={profileEmailMatches ? customerEmail : ''} editable={false}
                placeholder={t('checkout.emailProfileOnlyHint')} placeholderTextColor={COLORS.subtleText}
                keyboardType="email-address" autoCapitalize="none" style={styles.input} />
              <Text style={styles.mutedText}>{t('checkout.emailProfileOnlyHint')}</Text>

              {phoneVerifiedForCheckout ? (
                <View style={styles.verifiedBanner}>
                  <Ionicons name="checkmark-circle" size={16} color={COLORS.success} />
                  <Text style={styles.successText}>
                    {t('checkout.phoneVerifiedBanner')}
                  </Text>
                </View>
              ) : (
                <View style={styles.otpVerifyCard}>
                  <Text style={styles.otpVerifyTitle}>
                    {t('checkout.phoneOtpPromptTitle')}
                  </Text>
                  <Text style={styles.mutedText}>
                    {t('checkout.phoneOtpPromptBody')}
                  </Text>
                  <PhoneChannelChoice value={deliveryChannel} onChange={setDeliveryChannel} disabled={otpBusy} zaloAvailable={zaloAvailable} />
                  <View style={styles.btnRow}>
                    <View style={{ flex: 1 }}>
                      <PrimaryButton
                        label={otpBusy ? t('checkout.sendingOtp') : phoneCooldown.seconds > 0 ? `${i18n.language.startsWith('en') ? 'Resend in' : 'Gửi lại sau'} ${phoneCooldown.seconds}s` : t('checkout.sendOtpBtn')}
                        icon="call-outline"
                        onPress={() => void handleSendCheckoutPhoneOtp()}
                        variant="forest"
                        compact
                        disabled={otpBusy || phoneCooldown.seconds > 0 || !checkoutPhone || (deliveryChannel === 'zalo' && !zaloAvailable)}
                      />
                    </View>
                    <View style={{ flex: 1 }}>
                      <PrimaryButton
                        label={t('checkout.profileOtpBtn')}
                        icon="person-circle-outline"
                        onPress={onOpenProfileVerification}
                        variant="outline"
                        compact
                      />
                    </View>
                  </View>

                  {otpChallengeId ? (
                    <View style={styles.otpConfirmRow}>
                      <TextInput
                        value={otpCode}
                        onChangeText={setOtpCode}
                        placeholder={t('checkout.otpPlaceholder')}
                        placeholderTextColor={COLORS.subtleText}
                        keyboardType="number-pad"
                        maxLength={6}
                        style={[styles.input, { flex: 1, height: 42 }]}
                      />
                      <PrimaryButton
                        label={t('checkout.verifyOtpBtn')}
                        onPress={() => void handleVerifyCheckoutPhoneOtp()}
                        variant="coral"
                        compact
                        disabled={otpBusy || !/^\d{6}$/.test(otpCode.trim())}
                      />
                    </View>
                  ) : null}
                </View>
              )}

              <Text style={styles.label}>{t('checkout.noteLabel')}</Text>
              <TextInput
                value={bookingNote}
                onChangeText={setBookingNote}
                placeholder={t('checkout.notePlaceholder')}
                placeholderTextColor={COLORS.subtleText}
                style={styles.input}
              />

              <View style={styles.switchRow}>
                <Text style={styles.label}>{t('checkout.vatToggleLabel')}</Text>
                <Switch value={needVat} onValueChange={setNeedVat} />
              </View>

              {needVat ? (
                <View style={styles.vatBox}>
                  <TextInput
                    value={vatCompany}
                    onChangeText={setVatCompany}
                    placeholder={t('checkout.companyPlaceholder')}
                    placeholderTextColor={COLORS.subtleText}
                    style={styles.input}
                  />
                  <TextInput
                    value={vatTaxCode}
                    onChangeText={setVatTaxCode}
                    placeholder={t('checkout.taxCodePlaceholder')}
                    placeholderTextColor={COLORS.subtleText}
                    style={styles.input}
                  />
                </View>
              ) : null}

              {/* Terms & Conditions Box */}
              <View style={styles.conditionsBox}>
                <Text style={styles.conditionsHeading}>{t('checkout.conditionsHeading')}</Text>
                <Text style={styles.mutedText}>
                  {paymentMode === 'DIRECT'
                    ? t('checkout.conditionsDirect', { price: formatVnd(effectivePrice) })
                    : t('checkout.conditionsOnline', { amount: formatVnd(onlinePayableAmount) })}
                </Text>
                <View style={styles.switchRow}>
                  <Text style={styles.label}>{t('checkout.agreeLabel')}</Text>
                  <Switch value={escrowRulesAccepted} onValueChange={setEscrowRulesAccepted} />
                </View>
              </View>

              {paymentMode === 'DIRECT' ? (
                <PrimaryButton
                  label={
                    busy === 'DIRECT'
                      ? t('checkout.confirmingDirect')
                      : t('checkout.confirmDirectBtn', { price: formatVnd(effectivePrice) })
                  }
                  icon="checkmark-circle-outline"
                  onPress={() => void handleDirectBooking()}
                  variant="coral"
                  disabled={busy !== null || !canConfigure || !escrowRulesAccepted}
                />
              ) : (
                <PrimaryButton
                  label={
                    busy === 'PAY'
                      ? t('checkout.creatingPayment')
                      : t('checkout.createPaymentBtn', { amount: formatVnd(onlinePayableAmount) })
                  }
                  trailingIcon="arrow-forward"
                  onPress={() => void handleCreatePayment()}
                  variant="coral"
                  disabled={busy !== null || !canCreateOnlinePayment || !escrowRulesAccepted}
                />
              )}
            </View>

            {/* Step 3: Active Pending Gateway QR & Polling */}
            {qrString || pendingQr?.transfer || paymentUrl ? (
              <View style={styles.card}>
                <View style={styles.pollHeader}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                    <PulseDot color={COLORS.forest} size={6} />
                    <Text style={styles.cardTitle}>{t('checkout.scanQrTitle')}</Text>
                  </View>
                  <ActivityIndicator size="small" color={COLORS.forest} />
                </View>

                {qrString ? (
                  <QrMatrixView
                    value={qrString}
                    size={208}
                    caption={t('checkout.amountToTransfer', {
                      amount: formatVnd(currentPayment?.requestedAmount ?? onlinePayableAmount),
                    })}
                  />
                ) : null}

                {pendingQr?.transfer ? (
                  <View style={styles.transferBox}>
                    <Text style={styles.transferLine} selectable>
                      {t('checkout.bankLine', {
                        name: pendingQr.transfer.bankName,
                        code: pendingQr.transfer.bankCode,
                      })}
                    </Text>
                    <Text style={styles.transferLine} selectable>
                      {t('checkout.accountLine', {
                        acct: pendingQr.transfer.virtualAccount || pendingQr.transfer.bankAccount,
                      })}
                      {pendingQr.transfer.accountName}
                    </Text>
                    <Text style={styles.transferLine} selectable>
                      {t('checkout.transferMemo', { content: pendingQr.transfer.content })}
                    </Text>
                  </View>
                ) : null}

                {pendingQr?.sandbox ? (
                  <Text style={styles.sandboxHint}>
                    {t('checkout.sandboxWarning')}
                  </Text>
                ) : null}

                {paymentUrl ? (
                  <PrimaryButton
                    label={t('checkout.openPayOsBtn')}
                    onPress={() => {
                      const link = paymentUrl;
                      if (link) {
                        void Linking.openURL(link).catch(() =>
                          setError(t('checkout.payOsOpenFailed'))
                        );
                      }
                    }}
                    variant="ink"
                    compact
                  />
                ) : null}

                <Text style={styles.mutedText}>
                  {t('checkout.gatewayStatusPolling', {
                    status: currentPayment?.paymentStatus ?? 'PENDING',
                  })}
                </Text>
              </View>
            ) : null}

            <PrimaryButton
              label={busy === 'CANCEL' ? t('checkout.cancellingHold') : t('checkout.cancelHoldBtn')}
              onPress={() => void handleCancel()}
              variant="outline"
              compact
            />
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: COLORS.canvas },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: COLORS.white,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: COLORS.border,
    paddingHorizontal: SPACING.lg,
    paddingVertical: SPACING.sm + 3,
  },
  backCircle: {
    width: 34,
    height: 34,
    borderRadius: RADII.pill,
    backgroundColor: COLORS.surfaceSoft,
    borderWidth: 1,
    borderColor: COLORS.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  topTitle: { ...TYPOGRAPHY.cardTitle, color: COLORS.ink },
  timerPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: COLORS.forestSoft,
    borderWidth: 1,
    borderColor: '#CBE3D3',
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: RADII.pill,
  },
  timerPillExpired: {
    backgroundColor: COLORS.dangerBg,
    borderColor: '#FECACA',
  },
  timerPillText: {
    fontSize: 11.5,
    fontWeight: '800',
    color: COLORS.forest,
    fontVariant: ['tabular-nums'],
  },
  content: { padding: SPACING.lg, gap: SPACING.md + 2, paddingBottom: 40 },
  summaryCard: {
    borderRadius: RADII.xxl,
    padding: SPACING.lg + 2,
    gap: 5,
    ...(SHADOWS.card as object),
  },
  summaryTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  summaryTag: { fontSize: 11, fontWeight: '800', color: COLORS.mint },
  summaryVenue: { fontSize: 11, fontWeight: '600', color: 'rgba(255,255,255,0.72)' },
  summaryTitle: { ...TYPOGRAPHY.sectionTitle, color: COLORS.white },
  summarySub: { fontSize: 12.5, color: 'rgba(255,255,255,0.84)' },
  summaryPriceRow: {
    marginTop: 6,
    paddingTop: 8,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: 'rgba(255,255,255,0.16)',
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  summaryPriceLabel: { fontSize: 12, color: 'rgba(255,255,255,0.78)', fontWeight: '600' },
  summaryPriceValue: {
    fontSize: 20,
    fontWeight: '800',
    color: COLORS.mint,
    fontVariant: ['tabular-nums'],
  },
  card: {
    backgroundColor: COLORS.white,
    borderRadius: RADII.xl,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: SPACING.lg,
    gap: SPACING.sm + 2,
    ...(SHADOWS.soft as object),
  },
  cardTitle: { ...TYPOGRAPHY.sectionTitle, color: COLORS.ink },
  mutedText: { fontSize: 12.5, color: COLORS.muted, lineHeight: 18 },
  errorInline: { fontSize: 12.5, color: COLORS.danger, fontWeight: '600' },
  planStack: { gap: SPACING.sm },
  planOption: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    padding: SPACING.md,
    borderRadius: RADII.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.surfaceSoft,
  },
  planOptionActive: {
    borderColor: COLORS.forest,
    backgroundColor: COLORS.forestSoft,
  },
  planTitle: { fontSize: 13.5, fontWeight: '800', color: COLORS.ink },
  planSub: { fontSize: 11.5, color: COLORS.bodyInk, lineHeight: 16, marginTop: 2 },
  paymentMethodCard: {
    gap: SPACING.xs,
    padding: SPACING.md,
    borderRadius: RADII.md,
    backgroundColor: COLORS.forestSoft,
    borderWidth: 1,
    borderColor: '#CBE3D3',
  },
  paymentMethodTitle: { fontSize: 13, fontWeight: '700', color: COLORS.forest },
  methodGrid: {
    gap: SPACING.sm,
  },
  methodCard: {
    padding: SPACING.md,
    borderRadius: RADII.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.white,
    gap: 6,
  },
  methodCardActive: {
    borderColor: COLORS.forest,
    backgroundColor: COLORS.forestSoft,
  },
  methodTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  methodIconBadge: {
    width: 34,
    height: 34,
    borderRadius: 10,
    backgroundColor: COLORS.forestSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  methodIconBadgeActive: {
    backgroundColor: COLORS.forest,
  },
  methodPill: {
    backgroundColor: '#E7F7D4',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: RADII.pill,
  },
  methodPillText: {
    fontSize: 10.5,
    fontWeight: '700',
    color: COLORS.forest,
  },
  methodTitle: { fontSize: 13.5, fontWeight: '800', color: COLORS.ink, marginTop: 2 },
  methodSub: { fontSize: 11.5, color: COLORS.bodyInk, lineHeight: 16 },
  label: { fontSize: 12, fontWeight: '700', color: COLORS.bodyInk, marginTop: 2 },
  input: {
    backgroundColor: COLORS.surfaceSoft,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADII.md,
    paddingHorizontal: SPACING.md,
    height: 45,
    fontSize: 13.5,
    color: COLORS.ink,
  },
  phoneUnifiedRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.surfaceSoft,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADII.md,
    height: 45,
    overflow: 'hidden',
  },
  countryPrefixBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 11,
    height: '100%',
  },
  countryPrefixText: {
    fontSize: 12.5,
    fontWeight: '800',
    color: COLORS.ink,
    fontVariant: ['tabular-nums'],
  },
  phoneDivider: {
    width: 1,
    height: 22,
    backgroundColor: COLORS.border,
  },
  phoneInputBare: {
    flex: 1,
    paddingHorizontal: SPACING.md,
    fontSize: 13.5,
    color: COLORS.ink,
    paddingVertical: 0,
  },
  countryDropdown: {
    backgroundColor: COLORS.white,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADII.md,
    paddingVertical: 4,
  },
  countryOption: {
    paddingHorizontal: SPACING.md,
    paddingVertical: 8,
  },
  countryOptionText: { fontSize: 12.5, color: COLORS.ink },
  verifiedBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: COLORS.successBg,
    borderRadius: RADII.md,
    paddingHorizontal: SPACING.md,
    paddingVertical: 8,
  },
  successText: { fontSize: 12, color: COLORS.forest, fontWeight: '700', flex: 1 },
  otpVerifyCard: {
    backgroundColor: '#FFFBEB',
    borderWidth: 1,
    borderColor: '#FDE68A',
    borderRadius: RADII.lg,
    padding: SPACING.md,
    gap: SPACING.sm,
  },
  otpVerifyTitle: { fontSize: 12.5, fontWeight: '800', color: '#92400E' },
  otpConfirmRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    marginTop: 2,
  },
  switchRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 4,
    gap: SPACING.sm,
  },
  vatBox: { gap: SPACING.sm },
  conditionsBox: {
    backgroundColor: COLORS.surfaceSoft,
    borderRadius: RADII.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: SPACING.md,
    gap: 6,
  },
  conditionsHeading: { fontSize: 12, fontWeight: '800', color: COLORS.forest },
  pollHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  transferBox: {
    backgroundColor: COLORS.surfaceSoft,
    borderRadius: RADII.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: SPACING.md,
    gap: 4,
  },
  transferLine: { fontSize: 12, color: COLORS.ink, fontWeight: '600' },
  sandboxHint: {
    fontSize: 11.5,
    fontWeight: '700',
    color: '#B45309',
    textAlign: 'center',
  },
  confirmedRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  confirmedBadge: {
    backgroundColor: COLORS.successBg,
    color: COLORS.success,
    fontSize: 11,
    fontWeight: '800',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: RADII.pill,
  },
  orderIdText: { fontSize: 12, fontWeight: '800', color: COLORS.muted },
  accountingGrid: {
    backgroundColor: COLORS.surfaceSoft,
    borderRadius: RADII.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: SPACING.md,
    gap: 6,
  },
  accountingRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  accountingLabel: { fontSize: 12, color: COLORS.bodyInk, fontWeight: '600' },
  accountingVal: {
    fontSize: 13,
    fontWeight: '800',
    color: COLORS.ink,
    fontVariant: ['tabular-nums'],
  },
  pinBox: {
    backgroundColor: COLORS.forestSoft,
    borderRadius: RADII.lg,
    borderWidth: 1,
    borderColor: '#CBE3D3',
    padding: SPACING.md,
    alignItems: 'center',
    gap: 2,
  },
  pinLabel: { fontSize: 10.5, fontWeight: '800', color: COLORS.forest },
  pinValue: {
    fontSize: 24,
    fontWeight: '900',
    color: COLORS.forestDark,
    letterSpacing: 6,
    fontVariant: ['tabular-nums'],
  },
  btnRow: { flexDirection: 'row', gap: SPACING.sm },
  noticeBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: COLORS.successBg,
    borderRadius: RADII.lg,
    padding: SPACING.md,
  },
  noticeText: { flex: 1, fontSize: 12.5, color: COLORS.forest, fontWeight: '600' },
  errorBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: COLORS.dangerBg,
    borderRadius: RADII.lg,
    padding: SPACING.md,
  },
  errorText: { flex: 1, fontSize: 12.5, color: COLORS.danger, fontWeight: '600' },
});
