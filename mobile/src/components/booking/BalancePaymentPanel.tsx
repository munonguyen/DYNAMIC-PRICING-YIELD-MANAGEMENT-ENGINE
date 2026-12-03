import React, { useEffect, useRef, useState } from 'react';
import { Linking, StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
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
  const { t, i18n } = useTranslation();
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
          if (Number.isFinite(expiresAt)) {
            watchUntil.current = expiresAt + LATE_CONFIRMATION_WINDOW_MS;
          }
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
  }, [reservationId, onVerified, busy, revision, i18n.resolvedLanguage]);

  const balance = payment?.balancePayment;
  const qr =
    balance?.state === 'PENDING' && balance.qr && Date.parse(balance.qr.holdUntil) > Date.now()
      ? balance.qr
      : null;
  const qrExpiresAt = qr?.holdUntil;

  useEffect(() => {
    if (!qrExpiresAt) return;
    const timer = setTimeout(
      () => setRevision((value) => value + 1),
      Math.max(1, Date.parse(qrExpiresAt) - Date.now() + 1)
    );
    return () => clearTimeout(timer);
  }, [qrExpiresAt]);

  const transferAvailable = balance?.availableProviders?.includes('PAYOS') ?? true;

  const startBalancePayment = async () => {
    if (request.current || busy || loadFailed || balance?.state !== 'AVAILABLE') return;
    request.current = true;
    setBusy(true);
    setActionError(null);
    try {
      setPayment(await mobileApiClient.createPayOsBalance(reservationId));
    } catch (error) {
      setActionError(error instanceof Error ? error.message : t('balancePanel.createFailed'));
    } finally {
      request.current = false;
      setBusy(false);
    }
  };

  const paidInFull = payment?.paymentStatus === 'VERIFIED' && payment.remainingAtVenue === 0;
  const providerLabel = (gw: string) => t(`balancePanel.providers.${gw}`);

  return (
    <View style={styles.panel}>
      <Text style={styles.title}>{t('balancePanel.title')}</Text>
      {!payment && !loadFailed && <Text style={styles.detail}>{t('balancePanel.checking')}</Text>}
      {paidInFull && (
        <Text style={styles.detail} accessibilityLiveRegion="polite">
          {t('balancePanel.paidInFull')}
        </Text>
      )}
      {!balance && payment && !paidInFull && (
        <Text style={styles.detail}>{t('balancePanel.unavailable')}</Text>
      )}

      {balance?.state === 'AVAILABLE' && transferAvailable && (
        <>
          <Text style={styles.detail}>{providerLabel('PAYOS')}</Text>
          <PrimaryButton
            label={
              busy
                ? t('balancePanel.starting')
                : t('balancePanel.payBtn', {
                    provider: providerLabel('PAYOS'),
                    amount: formatVnd(balance.amount),
                  })
            }
            onPress={() => void startBalancePayment()}
            disabled={busy || loadFailed}
            variant="forest"
            compact
          />
        </>
      )}

      {balance?.state === 'AVAILABLE' && !transferAvailable && (
        <Text style={styles.detail}>{t('balancePanel.unavailable')}</Text>
      )}

      {balance?.state === 'PENDING' && (
        <Text style={styles.detail} accessibilityLiveRegion="polite">
          {qr ? t('balancePanel.pendingQr') : t('balancePanel.pendingServer')}
        </Text>
      )}

      {balance?.state === 'REVIEW_REQUIRED' && (
        <Text style={styles.detail} accessibilityLiveRegion="polite">
          {t('balancePanel.reviewRequired')}
        </Text>
      )}

      {qr && balance && (
        <>
          <QrMatrixView
            value={qr.payload}
            size={176}
            caption={`${providerLabel(balance.provider || 'PAYOS')} · ${formatVnd(balance.amount)}`}
          />
          {qr.transfer && (
            <Text style={styles.detail} selectable>
              {qr.transfer.bankName} · {qr.transfer.virtualAccount || qr.transfer.bankAccount}
              {'\n'}
              {qr.transfer.accountName}
              {'\n'}
              {t('balancePanel.transferContentPrefix', { content: qr.transfer.content })}
            </Text>
          )}
          {qr.sandbox && <Text style={styles.sandboxText}>{t('balancePanel.sandboxNotice')}</Text>}
        </>
      )}

      {balance?.state === 'PENDING' && balance.paymentUrl ? (
        <PrimaryButton
          label={t('balancePanel.reopenPayment')}
          onPress={() => void Linking.openURL(balance.paymentUrl!)}
          variant="ink"
          compact
        />
      ) : null}

      {actionError && !qr && !paidInFull && <Text style={styles.errorText}>{actionError}</Text>}
      {loadFailed && (
        <>
          <Text style={styles.detail}>{t('balancePanel.loadFailed')}</Text>
          <PrimaryButton
            label={t('balancePanel.recheckNow')}
            onPress={() => setRevision((value) => value + 1)}
            variant="outline"
            compact
          />
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  panel: {
    gap: SPACING.sm,
    padding: SPACING.md,
    borderRadius: RADII.lg,
    backgroundColor: COLORS.forestSoft,
    borderWidth: 1,
    borderColor: '#CBE3D3',
  },
  title: { ...TYPOGRAPHY.cardTitle, color: COLORS.forest },
  detail: { fontSize: 12, lineHeight: 17, color: COLORS.bodyInk },
  sandboxText: { fontSize: 11.5, fontWeight: '700', color: '#B45309' },
  errorText: { fontSize: 12, fontWeight: '700', color: COLORS.danger },
});
