import React, { useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { PrimaryButton } from '@/components/common/PrimaryButton';
import { QrMatrixView } from '@/components/common/QrMatrixView';
import { mobileApiClient } from '@/services/apiClient';
import { COLORS, RADII, SPACING, TYPOGRAPHY } from '@/theme';
import type { BookingPaymentStatus } from '@/types/domain';
import { formatVnd } from '@/utils/formatters';

interface BalancePaymentPanelProps {
  reservationId: string;
  onVerified: (payment: BookingPaymentStatus) => void;
}

const PENDING_POLL_MS = 3_000;
const RECONCILIATION_POLL_MS = 15_000;
const LATE_CONFIRMATION_WINDOW_MS = 2 * 60_000;

export function BalancePaymentPanel({ reservationId, onVerified }: BalancePaymentPanelProps) {
  const [payment, setPayment] = useState<BookingPaymentStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [revision, setRevision] = useState(0);
  const request = useRef(false);
  const watchUntil = useRef(0);

  useEffect(() => {
    if (busy) return;
    let active = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let retryDelay = PENDING_POLL_MS;

    const refresh = async () => {
      let delay: number | undefined;
      try {
        const status = await mobileApiClient.getBookingPaymentStatus(reservationId);
        if (!active || request.current) return;
        setPayment(status);
        setLoadFailed(false);
        retryDelay = PENDING_POLL_MS;

        const balance = status.balancePayment;
        if (status.paymentStatus === 'VERIFIED' && status.remainingAtVenue === 0) {
          onVerified(status);
        } else if (balance?.state === 'PENDING') {
          const expiresAt = Date.parse(balance.qr?.holdUntil ?? '');
          if (Number.isFinite(expiresAt)) watchUntil.current = expiresAt + LATE_CONFIRMATION_WINDOW_MS;
          delay = PENDING_POLL_MS;
        } else if (balance?.state === 'REVIEW_REQUIRED' || Date.now() < watchUntil.current) {
          delay = RECONCILIATION_POLL_MS;
        }
      } catch {
        if (!active || request.current) return;
        setLoadFailed(true);
        delay = retryDelay;
        retryDelay = Math.min(retryDelay * 2, 30_000);
      }
      if (active && delay !== undefined) timer = setTimeout(() => void refresh(), delay);
    };

    void refresh();
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [reservationId, onVerified, busy, revision]);

  const balance = payment?.balancePayment;
  const qr = balance?.state === 'PENDING' && balance.qr && Date.parse(balance.qr.holdUntil) > Date.now()
    ? balance.qr : null;
  const qrExpiresAt = qr?.holdUntil;
  useEffect(() => {
    if (!qrExpiresAt) return;
    const timer = setTimeout(() => setRevision((value) => value + 1),
      Math.max(1, Date.parse(qrExpiresAt) - Date.now() + 1));
    return () => clearTimeout(timer);
  }, [qrExpiresAt]);

  const createQr = async () => {
    if (request.current || busy || loadFailed || balance?.state !== 'AVAILABLE') return;
    request.current = true;
    setBusy(true);
    setActionError(null);
    try {
      setPayment(await mobileApiClient.createVietQrBalance(reservationId));
    } catch (error) {
      setLoadFailed(true);
      setActionError(error instanceof Error ? error.message : 'Chưa tạo được mã VietQR.');
    } finally {
      request.current = false;
      setBusy(false);
    }
  };

  const paidInFull = payment?.paymentStatus === 'VERIFIED' && payment.remainingAtVenue === 0;
  return (
    <View style={styles.panel}>
      <Text style={styles.title}>Thanh toán phần còn lại</Text>
      {!payment && !loadFailed && <Text style={styles.detail}>Đang kiểm tra số dư…</Text>}
      {paidInFull && <Text style={styles.detail} accessibilityLiveRegion="polite">Đã thanh toán đủ tiền sân.</Text>}
      {!balance && payment && !paidInFull && (
        <Text style={styles.detail}>Đơn hiện chưa có khoản nào có thể thanh toán qua VietQR.</Text>
      )}
      {balance?.state === 'AVAILABLE' && (
        <PrimaryButton
          label={busy ? 'Đang tạo mã…' : `Tạo mã VietQR · ${formatVnd(balance.amount)}`}
          onPress={() => void createQr()}
          disabled={busy || loadFailed}
          variant="forest"
          compact
        />
      )}
      {balance?.state === 'PENDING' && (
        <Text style={styles.detail} accessibilityLiveRegion="polite">
          {qr ? 'Đang chờ xác nhận từ ngân hàng.' : 'Đang kiểm tra trạng thái mã với máy chủ.'}
        </Text>
      )}
      {balance?.state === 'REVIEW_REQUIRED' && (
        <Text style={styles.detail} accessibilityLiveRegion="polite">Giao dịch đang được đối soát. Vui lòng chờ trước khi chuyển lại.</Text>
      )}
      {qr && balance && (
        <>
          <QrMatrixView value={qr.payload} size={172} caption={`VietQR · ${formatVnd(balance.amount)}`} />
          {qr.transfer && (
            <Text style={styles.detail} selectable>
              {qr.transfer.bankName} · {qr.transfer.virtualAccount || qr.transfer.bankAccount}{'\n'}
              {qr.transfer.accountName}{'\n'}Nội dung: {qr.transfer.content}
            </Text>
          )}
          {qr.sandbox && <Text style={styles.detail}>Mã thử nghiệm. Không chuyển tiền thật.</Text>}
        </>
      )}
      {actionError && !qr && !paidInFull && <Text style={styles.detail}>{actionError}</Text>}
      {loadFailed && (
        <>
          <Text style={styles.detail}>Chưa tải được trạng thái mới nhất. Hệ thống đang tự kiểm tra lại.</Text>
          <PrimaryButton label="Kiểm tra lại" onPress={() => setRevision((value) => value + 1)} variant="outline" compact />
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  panel: { gap: SPACING.sm, padding: SPACING.md, borderRadius: RADII.lg, backgroundColor: COLORS.mint },
  title: { ...TYPOGRAPHY.cardTitle, color: COLORS.forest },
  detail: { ...TYPOGRAPHY.caption, color: COLORS.ink },
});
