import React, { useEffect, useRef, useState } from 'react';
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
} from '@/types/domain';
import { mobileApiClient } from '@/services/apiClient';
import { COLORS, RADII, SPACING, TYPOGRAPHY } from '@/theme';
import { formatSlotWindow, formatVnd } from '@/utils/formatters';
import { PrimaryButton } from '@/components/common/PrimaryButton';
import { PillChip } from '@/components/common/PillChip';
import { QrMatrixView } from '@/components/common/QrMatrixView';

interface CheckoutScreenProps {
  listing: PublishedListing;
  quote: PriceQuote | null;
  selectedUnit: CourtFloorUnit | null;
  session: AuthSession | null;
  holdResult: HoldSlotResult | null;
  onHoldCreated: (hold: HoldSlotResult) => void;
  onOpenLogin: () => void;
  onOpenScheduleTickets: () => void;
  onBack: () => void;
}

const PROVIDER_LABELS: Record<CheckoutProvider, string> = {
  VIETQR_NAPAS: 'VietQR Ngân hàng',
  MOMO_WALLET: 'Ví MoMo QR',
  VNPAY_ESCROW: 'VNPAY Gateway',
};

export const CheckoutScreen: React.FC<CheckoutScreenProps> = ({
  listing,
  quote,
  selectedUnit,
  session,
  holdResult,
  onHoldCreated,
  onOpenLogin,
  onOpenScheduleTickets,
  onBack,
}) => {
  const [providers, setProviders] = useState<CheckoutProvider[]>([]);
  const [selectedProvider, setSelectedProvider] = useState<CheckoutProvider | null>(null);
  const [providerState, setProviderState] = useState<'LOADING' | 'READY' | 'ERROR'>('LOADING');
  const [providerRevision, setProviderRevision] = useState(0);
  const [paymentMode, setPaymentMode] = useState<'DEPOSIT' | 'FULL'>('DEPOSIT');
  const [customerName, setCustomerName] = useState(session?.fullName ?? '');
  const [customerPhone, setCustomerPhone] = useState('');
  const [customerEmail, setCustomerEmail] = useState(session?.email ?? '');
  const [verifiedProfileEmail, setVerifiedProfileEmail] = useState<{ email: string; verified: boolean } | null>(null);
  const contactEdited = useRef({ name: false, phone: false, email: false });
  const [needVat, setNeedVat] = useState(false);
  const [escrowRulesAccepted, setEscrowRulesAccepted] = useState(false);
  const [vatCompany, setVatCompany] = useState('');
  const [vatTaxCode, setVatTaxCode] = useState('');
  const [bookingNote, setBookingNote] = useState('');

  const [paymentStatus, setPaymentStatus] = useState<BookingPaymentStatus | null>(null);
  const [momoSession, setMomoSession] = useState<{ reservationId: string; qr: string | null; link: string | null } | null>(null);
  const [statusUncertain, setStatusUncertain] = useState(false);
  const paymentRequest = useRef({ epoch: 0, active: false });
  const [ticket, setTicket] = useState<MyTicketRecord | null>(null);
  const [cancelResult, setCancelResult] = useState<CancelBookingResult | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const emailVerifiedForCheckout = Boolean(verifiedProfileEmail?.verified
    && customerEmail.trim().toLowerCase() === verifiedProfileEmail.email.trim().toLowerCase());

  useEffect(() => {
    if (!session) { setVerifiedProfileEmail(null); return; }
    let active = true;
    void mobileApiClient.getAccountProfile().then((profile: AccountProfile) => {
      if (!active) return;
      setVerifiedProfileEmail({ email: profile.email, verified: profile.emailVerified });
      if (!contactEdited.current.name) setCustomerName(`${profile.firstName} ${profile.lastName}`.trim());
      if (!contactEdited.current.phone && profile.phone) setCustomerPhone(profile.phone);
      if (!contactEdited.current.email) setCustomerEmail(profile.email);
    }).catch(() => { if (active) setVerifiedProfileEmail(null); });
    return () => { active = false; };
  }, [session]);

  useEffect(() => {
    if (session) {
      setCustomerName((prev) => prev || session.fullName);
      setCustomerEmail((prev) => prev || session.email);
    }
  }, [session]);

  useEffect(() => {
    let active = true;
    setProviderState('LOADING');
    void mobileApiClient.getCheckoutProviders(listing.groupId)
      .then(list => {
        if (!active) return;
        setProviders(list);
        setSelectedProvider(current => current && list.includes(current) ? current : list[0] ?? null);
        setProviderState('READY');
      })
      .catch(() => {
        if (!active) return;
        setProviders([]);
        setSelectedProvider(null);
        setProviderState('ERROR');
      });
    return () => { active = false; };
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
        if (!loadedTicket && (status.paymentStatus === 'VERIFIED' || status.paymentStatus === 'NO_DEPOSIT')) {
          const rows = await mobileApiClient.getMyTickets(0, 1, holdResult.reservationId);
          const found = rows.find((t) => t.reservationId === holdResult.reservationId) ?? null;
          if (active && found) {
            setTicket(found);
            loadedTicket = true;
          }
        }
      } catch {
        // Keep the last known status and retry on the next tick.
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
  }, [holdResult, session]);

  const effectivePrice = holdResult?.lockedPrice ?? quote?.currentPrice ?? listing.basePrice;
  const depositAmount =
    holdResult?.depositAmount ?? Math.floor((effectivePrice * listing.depositPercent) / 100);
  const requiresFull = listing.balancePaymentMode === 'FULL_PREPAY';
  const payableAmount = requiresFull || paymentMode === 'FULL' || (listing.balancePaymentMode === 'DIRECT_OPTIONAL' && depositAmount === 0) ? effectivePrice : depositAmount;
  const currentPayment = paymentStatus?.reservationId === holdResult?.reservationId ? paymentStatus : null;
  const holdExpired = Boolean(holdResult?.holdExpiresAt && Date.parse(holdResult.holdExpiresAt) <= Date.now());
  const canConfigure = !holdExpired && !statusUncertain && currentPayment?.reservationStatus === 'HELD'
    && (currentPayment.paymentStatus === 'NOT_STARTED' || currentPayment.paymentStatus === 'FAILED');
  const canCreatePayment = canConfigure && providerState === 'READY'
    && selectedProvider !== null && providers.includes(selectedProvider) && payableAmount > 0;
  const awaitingGateway = !holdExpired && currentPayment?.reservationStatus === 'HELD'
    && currentPayment.paymentStatus === 'PENDING';
  const pendingQr = awaitingGateway ? currentPayment?.paymentQr : null;
  const pendingMoMo = awaitingGateway && currentPayment?.provider === 'MOMO_WALLET'
    && momoSession?.reservationId === holdResult?.reservationId ? momoSession : null;
  const canHold = quote?.groupId === listing.groupId && Date.parse(quote.expiresAt) > Date.now();

  const handleHoldSlot = async () => {
    if (!session) {
      onOpenLogin();
      return;
    }
    if (!quote || !canHold) {
      setError('Báo giá không còn hiệu lực. Hãy quay lại chọn khung giờ.');
      return;
    }
    setBusy('HOLD');
    setError(null);
    setNotice(null);
    try {
      const held = await mobileApiClient.holdCourtSlot({
        groupId: listing.groupId,
        slotStart: quote.slotStart,
        userId: session.userId,
        priceLockToken: quote.priceLockToken,
        idempotencyKey: `idem-${quote.tokenJti}`,
        unitId: selectedUnit?.id,
      });
      onHoldCreated(held);
      setNotice(`Đã giữ sân ${held.unitNumber} trong 10 phút.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Chưa giữ được sân.');
    } finally {
      setBusy(null);
    }
  };

  const handleDirectBooking = async () => {
    if (!holdResult || busy || !canConfigure) return;
    if (!escrowRulesAccepted) {
      setError('Vui lòng xác nhận tuân thủ Quy luật Bảo lãnh Ký quỹ hai chiều trước khi đặt.');
      return;
    }
    if (!customerName.trim() || !customerPhone.trim() || !customerEmail.trim()) {
      setError('Vui lòng nhập họ tên, số điện thoại và email nhận vé.');
      return;
    }
    if (!emailVerifiedForCheckout) {
      setError('Email phải được xác thực trong Hồ sơ & Xác thực trước khi đặt sân.');
      return;
    }
    setBusy('DIRECT');
    setError(null);
    try {
      await mobileApiClient.confirmPayAtVenue(holdResult.reservationId, {
        customerName: customerName.trim(),
        customerPhone: customerPhone.trim(),
        customerEmail: customerEmail.trim(),
        needVatInvoice: needVat,
        vatCompanyName: needVat ? vatCompany.trim() || undefined : undefined,
        vatTaxCode: needVat ? vatTaxCode.trim() || undefined : undefined,
        bookingNote: bookingNote.trim() || undefined,
      });
      setPaymentStatus(await mobileApiClient.getBookingPaymentStatus(holdResult.reservationId));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Chưa xác nhận được đơn trả tại sân.');
    } finally {
      setBusy(null);
    }
  };

  const handleCreatePayment = async () => {
    if (!holdResult || !canCreatePayment || !selectedProvider || busy || paymentRequest.current.active) return;
    if (!escrowRulesAccepted) {
      setError('Vui lòng đọc và xác nhận tuân thủ Quy luật Bảo lãnh Ký quỹ hai chiều trước khi thanh toán.');
      return;
    }
    if (!customerName.trim() || !customerPhone.trim()) {
      setError('Vui lòng nhập họ tên và số điện thoại liên hệ.');
      return;
    }
    if (!customerEmail.trim()) {
      setError('Vui lòng nhập email nhận vé.');
      return;
    }
    if (!emailVerifiedForCheckout) {
      setError('Email phải được xác thực trong Hồ sơ & Xác thực trước khi thanh toán.');
      return;
    }
    paymentRequest.current.active = true;
    paymentRequest.current.epoch += 1;
    setBusy('PAY');
    setStatusUncertain(true);
    setError(null);
    setNotice(null);
    try {
      const payload = {
        reservationId: holdResult.reservationId,
        amount: payableAmount,
        customerName: customerName.trim(),
        customerPhone: customerPhone.trim(),
        customerEmail: customerEmail.trim() || undefined,
        needVatInvoice: needVat,
        vatCompanyName: needVat ? vatCompany.trim() || undefined : undefined,
        vatTaxCode: needVat ? vatTaxCode.trim() || undefined : undefined,
        bookingNote: bookingNote.trim() || undefined,
      };
      if (selectedProvider === 'VIETQR_NAPAS') {
        await mobileApiClient.createVietQrPayment(payload);
        setNotice('Đã tạo mã chuyển khoản VietQR. Hãy quét QR hoặc chuyển khoản đúng nội dung.');
      } else if (selectedProvider === 'MOMO_WALLET') {
        const momo = await mobileApiClient.createMoMoPayment(payload);
        setMomoSession({ reservationId: holdResult.reservationId,
          qr: momo.qrCodeUrl || null, link: momo.deeplink || momo.payUrl || null });
        setNotice('Đã tạo phiên thanh toán MoMo. Mở ứng dụng MoMo hoặc quét QR để xác nhận.');
      } else {
        const vnpay = await mobileApiClient.createVnPayPayment(payload);
        if (vnpay.paymentUrl) {
          await Linking.openURL(vnpay.paymentUrl);
          setNotice('Đã mở cổng VNPAY. Sau khi hoàn tất, hệ thống tự động cập nhật vé.');
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Chưa khởi tạo được thanh toán.');
    } finally {
      try {
        const status = await mobileApiClient.getBookingPaymentStatus(holdResult.reservationId);
        setPaymentStatus(status);
        setStatusUncertain(false);
      } catch {
        // Keep the action locked until polling can verify the current state.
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
      setError(err instanceof Error ? err.message : 'Chưa gửi được email vé.');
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
      setNotice(
        `Đã hủy đơn. Mức hoàn theo chính sách ${formatVnd(res.refundAmount)} (${res.appliedRefundPercent}%).`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Chưa hủy được đơn.');
    } finally {
      setBusy(null);
    }
  };

  const qrString = pendingQr?.payload || pendingMoMo?.qr || null;
  const isConfirmed = currentPayment?.paymentStatus === 'VERIFIED' || currentPayment?.paymentStatus === 'NO_DEPOSIT';

  return (
    <SafeAreaView style={styles.root} edges={['top', 'bottom']}>
      <View style={styles.topBar}>
        <Pressable onPress={onBack}>
          <Text style={styles.backText}>← Quay lại</Text>
        </Pressable>
        <Text style={styles.topTitle}>Giữ chỗ &amp; Thanh toán</Text>
        <View style={{ width: 64 }} />
      </View>

      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        {/* Order Summary */}
        <View style={styles.summaryCard}>
          <Text style={styles.summaryTag}>{listing.sportName}</Text>
          <Text style={styles.summaryTitle}>{listing.groupName}</Text>
          <Text style={styles.summarySub}>
            {quote ? formatSlotWindow(quote.slotStart, quote.slotEnd) : 'Chưa chọn ca'}
            {holdResult
              ? ` • Sân ${holdResult.unitNumber}`
              : selectedUnit
                ? ` • Dự kiến ${selectedUnit.unitNumber}`
                : ''}
          </Text>
          <View style={styles.summaryPriceRow}>
            <Text style={styles.summaryPriceLabel}>Giá ca đã khóa</Text>
            <Text style={styles.summaryPriceValue}>{formatVnd(effectivePrice)}</Text>
          </View>
        </View>

        {!session ? (
          <View style={styles.card}>
            <Text style={styles.cardTitle}>Yêu cầu đăng nhập</Text>
            <Text style={styles.mutedText}>
              Bạn cần đăng nhập tài khoản để hệ thống giữ sân chống trùng và cấp vé QR/PIN.
            </Text>
            <PrimaryButton label="Đăng nhập / Đăng ký ngay" onPress={onOpenLogin} variant="forest" />
          </View>
        ) : !holdResult ? (
          <View style={styles.card}>
            <Text style={styles.cardTitle}>Bước 1: Khóa chỗ sân (ACID Hold 10 phút)</Text>
            <Text style={styles.mutedText}>
              Hệ thống sẽ giữ đúng {selectedUnit ? `sân ${selectedUnit.unitNumber}` : 'sân trống tốt nhất'} trong 10 phút với mức giá {formatVnd(effectivePrice)}.
            </Text>
            {!canHold && <Text style={styles.mutedText}>Hãy quay lại chọn khung giờ để lấy báo giá còn hiệu lực.</Text>}
            <PrimaryButton
              label={busy === 'HOLD' ? 'Đang khóa sân…' : 'Xác nhận Giữ sân ngay'}
              onPress={() => void handleHoldSlot()}
              variant="coral"
              disabled={busy !== null || !canHold}
            />
          </View>
        ) : cancelResult ? (
          <View style={styles.card}>
            <Text style={styles.cardTitle}>Đơn đã được hủy</Text>
            <Text style={styles.mutedText}>
              Mức hoàn theo chính sách: {formatVnd(cancelResult.refundAmount)} •
              Phí giữ lại: {formatVnd(cancelResult.forfeitedAmount)}
            </Text>
            <PrimaryButton label="Xem Lịch & Vé của tôi" onPress={onOpenScheduleTickets} variant="forest" />
          </View>
        ) : isConfirmed ? (
          <View style={styles.card}>
            <Text style={styles.confirmedBadge}>✓ ĐÃ XÁC NHẬN ĐẶT SÂN</Text>
            <Text style={styles.cardTitle}>
              Sân {ticket?.unitNumber || holdResult.unitNumber} • Mã đơn {holdResult.reservationId.slice(0, 8)}
            </Text>

            {ticket?.qrToken ? (
              <QrMatrixView
                value={ticket.qrToken}
                size={200}
                caption="Xuất trình mã QR này cho nhân viên quầy khi nhận sân"
              />
            ) : null}

            {ticket?.checkinPinCode ? (
              <View style={styles.pinBox}>
                <Text style={styles.pinLabel}>MÃ PIN NHẬN SÂN 1 LẦN</Text>
                <Text style={styles.pinValue}>{ticket.checkinPinCode}</Text>
              </View>
            ) : null}

            <Text style={styles.mutedText}>
              Đã thu online: {formatVnd(currentPayment?.paidAmount ?? 0)} • Còn lại:{' '}
              {formatVnd(currentPayment?.remainingAtVenue ?? 0)}
            </Text>

            <View style={styles.btnRow}>
              <View style={{ flex: 1 }}>
                <PrimaryButton
                  label={busy === 'EMAIL' ? 'Đang gửi…' : 'Gửi lại vé Email'}
                  onPress={() => void handleResendEmail()}
                  variant="outline"
                  compact
                />
              </View>
              <View style={{ flex: 1 }}>
                <PrimaryButton
                  label="Lịch & Vé của tôi"
                  onPress={onOpenScheduleTickets}
                  variant="forest"
                  compact
                />
              </View>
            </View>

            <PrimaryButton
              label={busy === 'CANCEL' ? 'Đang hủy…' : 'Hủy lịch theo chính sách'}
              onPress={() => void handleCancel()}
              variant="danger"
              compact
            />
          </View>
        ) : (
          <>
            {/* Step 2: Payment configuration */}
            <View style={styles.card}>
              <Text style={styles.cardTitle}>Bước 2: Hình thức thanh toán</Text>

              {listing.balancePaymentMode === 'DIRECT_OPTIONAL' && currentPayment?.paymentStatus === 'NOT_STARTED' && (
                <PrimaryButton label="Đặt không cọc · Trả tại sân" onPress={() => void handleDirectBooking()}
                  disabled={!canConfigure || busy !== null || !escrowRulesAccepted} variant="outline" />
              )}
              {requiresFull ? <Text style={styles.mutedText}>Trả đủ online {formatVnd(effectivePrice)} khi đặt sân.</Text> : depositAmount > 0 ? (
                <View style={styles.chipsRow}>
                  <PillChip
                    label={`Đặt cọc ${listing.depositPercent}% (${formatVnd(depositAmount)})`}
                    active={paymentMode === 'DEPOSIT'}
                    disabled={!canConfigure || busy !== null}
                    onPress={() => setPaymentMode('DEPOSIT')}
                  />
                  <PillChip
                    label={`Trả đủ 100% (${formatVnd(effectivePrice)})`}
                    active={paymentMode === 'FULL'}
                    disabled={!canConfigure || busy !== null}
                    onPress={() => setPaymentMode('FULL')}
                  />
                </View>
              ) : (
                <Text style={styles.mutedText}>Ca này không yêu cầu đặt cọc online.</Text>
              )}

              {providerState === 'READY' && providers.length > 0 ? (
                <View style={styles.chipsRow}>
                  {providers.map(prov => (
                    <PillChip key={prov} label={PROVIDER_LABELS[prov]} active={selectedProvider === prov}
                      disabled={!canConfigure || busy !== null} onPress={() => setSelectedProvider(prov)} />
                  ))}
                </View>
              ) : (
                <View>
                  <Text style={styles.mutedText}>
                    {providerState === 'LOADING' ? 'Đang tải phương thức thanh toán…'
                      : providerState === 'ERROR' ? 'Chưa tải được phương thức thanh toán.'
                      : 'Hiện chưa có phương thức thanh toán online khả dụng.'}
                  </Text>
                  {providerState !== 'LOADING' && (
                    <PrimaryButton label="Tải lại phương thức" onPress={() => setProviderRevision(value => value + 1)}
                      variant="outline" compact />
                  )}
                </View>
              )}
              {holdExpired && <Text style={styles.mutedText}>Lượt giữ sân đã hết hạn. Hãy quay lại chọn ca.</Text>}
              {!holdExpired && !canConfigure && (
                <Text style={styles.mutedText}>
                  {statusUncertain || !currentPayment ? 'Đang kiểm tra trạng thái đơn với máy chủ…'
                    : awaitingGateway ? 'Đang chờ cổng thanh toán xác nhận giao dịch.'
                    : 'Trạng thái đơn hiện tại không cho phép tạo giao dịch mới.'}
                </Text>
              )}

              <Text style={styles.label}>Họ và tên người nhận sân *</Text>
              <TextInput
                value={customerName}
                onChangeText={value => { contactEdited.current.name = true; setCustomerName(value); }}
                placeholder="Nguyễn Văn A"
                style={styles.input}
              />

              <Text style={styles.label}>Số điện thoại *</Text>
              <TextInput
                value={customerPhone}
                onChangeText={value => { contactEdited.current.phone = true; setCustomerPhone(value); }}
                placeholder="090xxxxxxx"
                keyboardType="phone-pad"
                style={styles.input}
              />

              <Text style={styles.label}>Email nhận vé QR &amp; hóa đơn *</Text>
              <TextInput
                value={customerEmail}
                onChangeText={value => { contactEdited.current.email = true; setCustomerEmail(value); }}
                placeholder="email@arenapulse.vn"
                keyboardType="email-address"
                autoCapitalize="none"
                style={styles.input}
              />
              <Text style={emailVerifiedForCheckout ? styles.successText : styles.mutedText}>
                {emailVerifiedForCheckout ? 'Email đã xác thực.' : 'Email phải được xác thực trong Hồ sơ & Xác thực trước khi tiếp tục.'}
              </Text>

              <Text style={styles.label}>Ghi chú tại quầy (tùy chọn)</Text>
              <TextInput
                value={bookingNote}
                onChangeText={setBookingNote}
                placeholder="Cần mượn thêm vợt hoặc bóng..."
                style={styles.input}
              />

              <View style={styles.switchRow}>
                <Text style={styles.label}>Yêu cầu xuất hóa đơn VAT</Text>
                <Switch value={needVat} onValueChange={setNeedVat} />
              </View>

              {needVat ? (
                <View style={styles.vatBox}>
                  <TextInput
                    value={vatCompany}
                    onChangeText={setVatCompany}
                    placeholder="Tên công ty / đơn vị..."
                    style={styles.input}
                  />
                  <TextInput
                    value={vatTaxCode}
                    onChangeText={setVatTaxCode}
                    placeholder="Mã số thuế (10 hoặc 13 số)..."
                    style={styles.input}
                  />
                </View>
              ) : null}

              <View style={styles.vatBox}>
                <Text style={[styles.label, { color: COLORS.forest, fontWeight: '700' }]}>
                  Điều kiện thanh toán và quyết toán
                </Text>
                <Text style={styles.mutedText}>
                  Tiền trả online đi vào tài khoản thu của ArenaPulse. Sau khi nhận sân và thanh toán đủ, khoản phải trả chủ sân được giữ để đối soát ít nhất 24 giờ tính từ cuối ca hoặc lúc nhận sân nếu muộn hơn. Đơn trả tại quầy được nhân viên ghi biên nhận tại sân.
                </Text>
                <View style={styles.switchRow}>
                  <Text style={styles.label}>Tôi xác nhận tuân thủ quy tắc Ký quỹ *</Text>
                  <Switch value={escrowRulesAccepted} onValueChange={setEscrowRulesAccepted} />
                </View>
              </View>

              <PrimaryButton
                label={
                  busy === 'PAY'
                    ? 'Đang tạo giao dịch…'
                    : `Tạo thanh toán ${formatVnd(payableAmount)}`
                }
                onPress={() => void handleCreatePayment()}
                variant="coral"
                disabled={busy !== null || !canCreatePayment || !escrowRulesAccepted}
              />
            </View>

            {/* Step 3: Active QR & Polling */}
            {qrString || pendingQr?.transfer || pendingMoMo?.link ? (
              <View style={styles.card}>
                <View style={styles.pollHeader}>
                  <Text style={styles.cardTitle}>Quét QR thanh toán</Text>
                  <ActivityIndicator size="small" color={COLORS.forest} />
                </View>

                {qrString ? (
                  <QrMatrixView
                    value={qrString}
                    size={208}
                    caption={`Số tiền: ${formatVnd(currentPayment?.requestedAmount ?? payableAmount)}`}
                  />
                ) : null}

                {pendingQr?.transfer ? (
                  <View style={styles.transferBox}>
                    <Text style={styles.transferLine}>
                      Ngân hàng: {pendingQr.transfer.bankName} ({pendingQr.transfer.bankCode})
                    </Text>
                    <Text style={styles.transferLine}>
                      STK: {pendingQr.transfer.virtualAccount || pendingQr.transfer.bankAccount} • {pendingQr.transfer.accountName}
                    </Text>
                    <Text style={styles.transferLine}>
                      Nội dung CK: {pendingQr.transfer.content}
                    </Text>
                  </View>
                ) : null}
                {pendingQr?.sandbox ? (
                  <Text style={styles.mutedText}>Mã thử nghiệm. Không chuyển tiền thật.</Text>
                ) : null}

                {pendingMoMo?.link ? (
                  <PrimaryButton
                    label="Mở ứng dụng MoMo"
                    onPress={() => {
                      const link = pendingMoMo.link;
                      if (link) void Linking.openURL(link).catch(() => setError('Chưa mở được ứng dụng MoMo.'));
                    }}
                    variant="ink"
                    compact
                  />
                ) : null}

                <Text style={styles.mutedText}>
                  Trạng thái cổng: {currentPayment?.paymentStatus ?? 'PENDING'} (tự động kiểm tra mỗi 3 giây).
                </Text>
              </View>
            ) : null}

            <PrimaryButton
              label={busy === 'CANCEL' ? 'Đang hủy giữ sân…' : 'Hủy lượt giữ sân này'}
              onPress={() => void handleCancel()}
              variant="outline"
              compact
            />
          </>
        )}

        {notice ? (
          <View style={styles.noticeBox}>
            <Text style={styles.noticeText}>{notice}</Text>
          </View>
        ) : null}
        {error ? (
          <View style={styles.errorBox}>
            <Text style={styles.errorText}>{error}</Text>
          </View>
        ) : null}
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
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
    paddingHorizontal: SPACING.lg,
    paddingVertical: SPACING.md,
  },
  backText: { fontSize: 13, fontWeight: '700', color: COLORS.ink },
  topTitle: { ...TYPOGRAPHY.sectionTitle, color: COLORS.ink },
  content: { padding: SPACING.lg, gap: SPACING.md, paddingBottom: 40 },
  summaryCard: {
    backgroundColor: COLORS.forestDark,
    borderRadius: RADII.xl,
    padding: SPACING.lg,
    gap: 6,
  },
  summaryTag: { fontSize: 11, fontWeight: '700', color: COLORS.mint },
  summaryTitle: { ...TYPOGRAPHY.sectionTitle, color: COLORS.white },
  summarySub: { fontSize: 12.5, color: 'rgba(255,255,255,0.82)' },
  summaryPriceRow: {
    marginTop: 6,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  summaryPriceLabel: { fontSize: 12, color: 'rgba(255,255,255,0.75)' },
  summaryPriceValue: { fontSize: 18, fontWeight: '800', color: COLORS.mint },
  card: {
    backgroundColor: COLORS.white,
    borderRadius: RADII.xl,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: SPACING.lg,
    gap: SPACING.sm + 2,
  },
  cardTitle: { ...TYPOGRAPHY.sectionTitle, color: COLORS.ink },
  mutedText: { fontSize: 12.5, color: COLORS.muted, lineHeight: 18 },
  successText: { fontSize: 12.5, color: COLORS.forest, lineHeight: 18, fontWeight: '600' },
  chipsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.sm },
  label: { fontSize: 12, fontWeight: '600', color: COLORS.ink, marginTop: 2 },
  input: {
    backgroundColor: COLORS.surfaceSoft,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADII.md,
    paddingHorizontal: SPACING.md,
    paddingVertical: 10,
    fontSize: 13.5,
    color: COLORS.ink,
  },
  switchRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 4 },
  vatBox: { gap: SPACING.sm },
  pollHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  transferBox: {
    backgroundColor: COLORS.surfaceSoft,
    borderRadius: RADII.md,
    padding: SPACING.md,
    gap: 4,
  },
  transferLine: { fontSize: 12, color: COLORS.ink, fontWeight: '600' },
  confirmedBadge: {
    alignSelf: 'flex-start',
    backgroundColor: COLORS.successBg,
    color: COLORS.success,
    fontSize: 11,
    fontWeight: '800',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: RADII.pill,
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
  pinLabel: { fontSize: 10.5, fontWeight: '700', color: COLORS.forest },
  pinValue: { fontSize: 24, fontWeight: '800', color: COLORS.forestDark, letterSpacing: 6 },
  btnRow: { flexDirection: 'row', gap: SPACING.sm },
  noticeBox: { backgroundColor: COLORS.successBg, borderRadius: RADII.md, padding: SPACING.md },
  noticeText: { fontSize: 12.5, color: COLORS.forest, fontWeight: '600' },
  errorBox: { backgroundColor: COLORS.dangerBg, borderRadius: RADII.md, padding: SPACING.md },
  errorText: { fontSize: 12.5, color: COLORS.danger, fontWeight: '600' },
});
