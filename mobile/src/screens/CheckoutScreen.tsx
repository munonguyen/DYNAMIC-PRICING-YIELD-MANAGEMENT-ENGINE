import React, { useEffect, useState } from 'react';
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
  const [selectedProvider, setSelectedProvider] = useState<CheckoutProvider>('VIETQR_NAPAS');
  const [paymentMode, setPaymentMode] = useState<'DEPOSIT' | 'FULL'>('DEPOSIT');
  const [customerName, setCustomerName] = useState(session?.fullName ?? '');
  const [customerPhone, setCustomerPhone] = useState('');
  const [customerEmail, setCustomerEmail] = useState(session?.email ?? '');
  const [needVat, setNeedVat] = useState(false);
  const [vatCompany, setVatCompany] = useState('');
  const [vatTaxCode, setVatTaxCode] = useState('');
  const [bookingNote, setBookingNote] = useState('');

  const [paymentStatus, setPaymentStatus] = useState<BookingPaymentStatus | null>(null);
  const [momoQrPayload, setMomoQrPayload] = useState<string | null>(null);
  const [momoDeeplink, setMomoDeeplink] = useState<string | null>(null);
  const [ticket, setTicket] = useState<MyTicketRecord | null>(null);
  const [cancelResult, setCancelResult] = useState<CancelBookingResult | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (session) {
      setCustomerName((prev) => prev || session.fullName);
      setCustomerEmail((prev) => prev || session.email);
    }
  }, [session]);

  useEffect(() => {
    void mobileApiClient
      .getCheckoutProviders()
      .then((list) => {
        setProviders(list);
        if (list.length > 0 && !list.includes(selectedProvider)) {
          setSelectedProvider(list[0]);
        }
      })
      .catch(() => {});
  }, [selectedProvider]);

  useEffect(() => {
    if (!holdResult || !session) return;
    let active = true;
    const poll = async () => {
      try {
        const status = await mobileApiClient.getBookingPaymentStatus(holdResult.reservationId);
        if (!active) return;
        setPaymentStatus(status);
        if (status.paymentStatus === 'VERIFIED' || status.paymentStatus === 'NO_DEPOSIT') {
          const rows = await mobileApiClient.getMyTickets(0, 10);
          const found = rows.find((t) => t.reservationId === holdResult.reservationId) ?? null;
          if (active && found) setTicket(found);
        }
      } catch {
        // retry on next tick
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
  const payableAmount =
    listing.depositPercent <= 0
      ? 0
      : paymentMode === 'FULL'
        ? effectivePrice
        : depositAmount;

  const handleHoldSlot = async () => {
    if (!session) {
      onOpenLogin();
      return;
    }
    if (!quote) {
      setError('Báo giá khóa sân chưa sẵn sàng. Hãy quay lại chọn khung giờ.');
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

  const handleCreatePayment = async () => {
    if (!holdResult) return;
    if (!customerName.trim() || !customerPhone.trim()) {
      setError('Vui lòng nhập họ tên và số điện thoại liên hệ.');
      return;
    }
    setBusy('PAY');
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
        setMomoQrPayload(momo.qrCodeUrl || momo.payUrl || null);
        setMomoDeeplink(momo.deeplink || momo.payUrl || null);
        setNotice('Đã tạo phiên thanh toán MoMo. Mở ứng dụng MoMo hoặc quét QR để xác nhận.');
      } else {
        const vnpay = await mobileApiClient.createVnPayPayment(payload);
        if (vnpay.paymentUrl) {
          await Linking.openURL(vnpay.paymentUrl);
          setNotice('Đã mở cổng VNPAY. Sau khi hoàn tất, hệ thống tự động cập nhật vé.');
        }
      }
      const status = await mobileApiClient.getBookingPaymentStatus(holdResult.reservationId);
      setPaymentStatus(status);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Chưa khởi tạo được thanh toán.');
    } finally {
      setBusy(null);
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
        `Đã hủy đơn. Hoàn ${formatVnd(res.refundAmount)} (${res.appliedRefundPercent}%).`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Chưa hủy được đơn.');
    } finally {
      setBusy(null);
    }
  };

  const qrString =
    paymentStatus?.paymentQr?.payload || momoQrPayload || null;
  const isConfirmed =
    paymentStatus?.paymentStatus === 'VERIFIED' ||
    paymentStatus?.paymentStatus === 'NO_DEPOSIT';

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
            <PrimaryButton
              label={busy === 'HOLD' ? 'Đang khóa sân…' : 'Xác nhận Giữ sân ngay'}
              onPress={() => void handleHoldSlot()}
              variant="coral"
              disabled={busy !== null}
            />
          </View>
        ) : cancelResult ? (
          <View style={styles.card}>
            <Text style={styles.cardTitle}>Đơn đã được hủy</Text>
            <Text style={styles.mutedText}>
              Trạng thái: {cancelResult.status} • Hoàn lại: {formatVnd(cancelResult.refundAmount)} •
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
              Đã thu online: {formatVnd(paymentStatus?.paidAmount ?? 0)} • Còn thanh toán tại sân:{' '}
              {formatVnd(paymentStatus?.remainingAtVenue ?? 0)}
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

              {listing.depositPercent > 0 ? (
                <View style={styles.chipsRow}>
                  <PillChip
                    label={`Đặt cọc ${listing.depositPercent}% (${formatVnd(depositAmount)})`}
                    active={paymentMode === 'DEPOSIT'}
                    onPress={() => setPaymentMode('DEPOSIT')}
                  />
                  <PillChip
                    label={`Trả đủ 100% (${formatVnd(effectivePrice)})`}
                    active={paymentMode === 'FULL'}
                    onPress={() => setPaymentMode('FULL')}
                  />
                </View>
              ) : (
                <Text style={styles.mutedText}>Ca này không yêu cầu đặt cọc online.</Text>
              )}

              <View style={styles.chipsRow}>
                {(providers.length > 0
                  ? providers
                  : (['VIETQR_NAPAS', 'MOMO_WALLET', 'VNPAY_ESCROW'] as CheckoutProvider[])
                ).map((prov) => (
                  <PillChip
                    key={prov}
                    label={PROVIDER_LABELS[prov] || prov}
                    active={selectedProvider === prov}
                    onPress={() => setSelectedProvider(prov)}
                  />
                ))}
              </View>

              <Text style={styles.label}>Họ và tên người nhận sân *</Text>
              <TextInput
                value={customerName}
                onChangeText={setCustomerName}
                placeholder="Nguyễn Văn A"
                style={styles.input}
              />

              <Text style={styles.label}>Số điện thoại *</Text>
              <TextInput
                value={customerPhone}
                onChangeText={setCustomerPhone}
                placeholder="090xxxxxxx"
                keyboardType="phone-pad"
                style={styles.input}
              />

              <Text style={styles.label}>Email nhận vé QR &amp; hóa đơn</Text>
              <TextInput
                value={customerEmail}
                onChangeText={setCustomerEmail}
                placeholder="email@arenapulse.vn"
                keyboardType="email-address"
                autoCapitalize="none"
                style={styles.input}
              />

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

              <PrimaryButton
                label={
                  busy === 'PAY'
                    ? 'Đang tạo giao dịch…'
                    : `Tạo thanh toán ${formatVnd(payableAmount)}`
                }
                onPress={() => void handleCreatePayment()}
                variant="coral"
                disabled={busy !== null}
              />
            </View>

            {/* Step 3: Active QR & Polling */}
            {qrString || paymentStatus?.paymentQr?.transfer || momoDeeplink ? (
              <View style={styles.card}>
                <View style={styles.pollHeader}>
                  <Text style={styles.cardTitle}>Quét QR thanh toán</Text>
                  <ActivityIndicator size="small" color={COLORS.forest} />
                </View>

                {qrString ? (
                  <QrMatrixView
                    value={qrString}
                    size={208}
                    caption={`Số tiền: ${formatVnd(paymentStatus?.requestedAmount ?? payableAmount)}`}
                  />
                ) : null}

                {paymentStatus?.paymentQr?.transfer ? (
                  <View style={styles.transferBox}>
                    <Text style={styles.transferLine}>
                      Ngân hàng: {paymentStatus.paymentQr.transfer.bankName} ({paymentStatus.paymentQr.transfer.bankCode})
                    </Text>
                    <Text style={styles.transferLine}>
                      STK: {paymentStatus.paymentQr.transfer.bankAccount} • {paymentStatus.paymentQr.transfer.accountName}
                    </Text>
                    <Text style={styles.transferLine}>
                      Nội dung CK: {paymentStatus.paymentQr.transfer.content}
                    </Text>
                  </View>
                ) : null}

                {momoDeeplink ? (
                  <PrimaryButton
                    label="Mở ứng dụng MoMo"
                    onPress={() => void Linking.openURL(momoDeeplink)}
                    variant="ink"
                    compact
                  />
                ) : null}

                <Text style={styles.mutedText}>
                  Trạng thái cổng: {paymentStatus?.paymentStatus ?? 'PENDING'} (tự động kiểm tra mỗi 3 giây).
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
