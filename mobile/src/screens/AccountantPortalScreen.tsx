import React, { useCallback, useEffect, useState } from 'react';
import {
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import type {
  AdminCommissionRule,
  AdminLedgerEntry,
  AuthSession,
  PlatformRevenueReport,
  ReconciliationSummary,
  VietQrReviewItem,
} from '@/types/domain';
import { mobileApiClient } from '@/services/apiClient';
import { COLORS, RADII, SPACING, TYPOGRAPHY } from '@/theme';
import { formatDateTimeVi, formatVnd } from '@/utils/formatters';
import { PrimaryButton } from '@/components/common/PrimaryButton';
import { PillChip } from '@/components/common/PillChip';
import { MetricCard } from '@/components/common/MetricCard';

interface AccountantPortalScreenProps {
  session: AuthSession;
}

type AccountantSubTab = 'REVENUE' | 'SETTLEMENTS' | 'ORDERS_VAT' | 'LEDGER' | 'GATEWAY';

export const AccountantPortalScreen: React.FC<AccountantPortalScreenProps> = ({ session }) => {
  const [subTab, setSubTab] = useState<AccountantSubTab>('REVENUE');
  const [report, setReport] = useState<PlatformRevenueReport | null>(null);
  const [recon, setRecon] = useState<ReconciliationSummary | null>(null);
  const [rules, setRules] = useState<AdminCommissionRule[]>([]);
  const [ledger, setLedger] = useState<AdminLedgerEntry[]>([]);
  const [vietQrQueue, setVietQrQueue] = useState<VietQrReviewItem[]>([]);
  const [loading, setLoading] = useState(false);

  const [payoutRef, setPayoutRef] = useState('');
  const [vatInvoiceNo, setVatInvoiceNo] = useState('');
  const [vietQrNote, setVietQrNote] = useState('');
  const [vnpayTxnRef, setVnpayTxnRef] = useState('');
  const [vnpayRefundAmt, setVnpayRefundAmt] = useState('');
  const [gatewayOutput, setGatewayOutput] = useState<string | null>(null);

  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadFinance = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [rep, rec, rul, led, vqr] = await Promise.all([
        mobileApiClient.fetchPlatformRevenueReport(),
        mobileApiClient.getReconciliation(),
        mobileApiClient.fetchCommissionRules(),
        mobileApiClient.fetchLedgerEntries(undefined, 50),
        mobileApiClient.getVietQrReviewQueue(),
      ]);
      setReport(rep);
      setRecon(rec);
      setRules(rul);
      setLedger(led);
      setVietQrQueue(vqr);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Chưa tải được dữ liệu kế toán.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadFinance();
  }, [loadFinance]);

  const handleDisburse = async (tenantId: string, amount: number, tenantName: string) => {
    const ref = payoutRef.trim() || `UNC-${Date.now().toString().slice(-6)}`;
    setError(null);
    try {
      const res = await mobileApiClient.recordPartnerPayout({
        tenantId,
        amount,
        bankTransferRef: ref,
        settlementPeriodLabel: 'Quyết toán Mobile',
      });
      setPayoutRef('');
      setNotice(`Đã giải ngân ${formatVnd(res.disbursedAmount)} cho ${tenantName}.`);
      await loadFinance();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Giải ngân thất bại.');
    }
  };

  const handleIssueVat = async (bookingId: string, company: string, taxCode: string) => {
    const inv = vatInvoiceNo.trim() || `VAT-${Date.now().toString().slice(-6)}`;
    setError(null);
    try {
      await mobileApiClient.issueVatInvoice(bookingId, {
        invoiceNumber: inv,
        companyName: company,
        taxCode,
      });
      setVatInvoiceNo('');
      setNotice(`Đã phát hành hóa đơn điện tử ${inv}.`);
      await loadFinance();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Xuất hóa đơn VAT thất bại.');
    }
  };

  const handleCloseVietQr = async (id: string) => {
    try {
      await mobileApiClient.closeVietQrReview(id, vietQrNote.trim() || 'Đã đối soát trên mobile');
      setVietQrNote('');
      setNotice('Đã đóng mục đối soát VietQR.');
      await loadFinance();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không đóng được đối soát VietQR.');
    }
  };

  const handleVnPayQuery = async () => {
    if (!vnpayTxnRef.trim()) return;
    setError(null);
    try {
      const res = await mobileApiClient.queryVnPayTransaction({ txnRef: vnpayTxnRef.trim() });
      setGatewayOutput(
        `QueryDR ${res.txnRef}: Mã ${res.responseCode} (${res.message}) • ${formatVnd(res.amountVnd)}`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'QueryDR VNPAY thất bại.');
    }
  };

  const handleVnPayRefund = async () => {
    if (!vnpayTxnRef.trim() || !vnpayRefundAmt.trim()) return;
    setError(null);
    try {
      const res = await mobileApiClient.refundVnPayTransaction({
        txnRef: vnpayTxnRef.trim(),
        amountVnd: Number(vnpayRefundAmt),
        transactionType: '02',
        createdBy: session.username,
      });
      setGatewayOutput(
        `Refund ${res.txnRef}: ${res.status} (${res.message}) • ${formatVnd(res.refundAmountVnd)}`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Hoàn tiền VNPAY thất bại.');
    }
  };

  return (
    <View style={styles.root}>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={styles.tabBar}
        contentContainerStyle={styles.tabContent}
      >
        <PillChip label="Doanh thu" active={subTab === 'REVENUE'} onPress={() => setSubTab('REVENUE')} />
        <PillChip label="Quyết toán" active={subTab === 'SETTLEMENTS'} onPress={() => setSubTab('SETTLEMENTS')} />
        <PillChip label="Đơn & VAT" active={subTab === 'ORDERS_VAT'} onPress={() => setSubTab('ORDERS_VAT')} />
        <PillChip label="Sổ cái Kép" active={subTab === 'LEDGER'} onPress={() => setSubTab('LEDGER')} />
        <PillChip
          label={`Đối soát (${vietQrQueue.length})`}
          active={subTab === 'GATEWAY'}
          onPress={() => setSubTab('GATEWAY')}
        />
      </ScrollView>

      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={loading} onRefresh={() => void loadFinance()} />}
      >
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

        {subTab === 'REVENUE' ? (
          <>
            <View style={styles.metricsRow}>
              <MetricCard
                label="Tổng GMV sàn"
                value={formatVnd(report?.grossMerchandiseValue ?? 0)}
                accentColor={COLORS.forest}
              />
              <MetricCard
                label="Hoa hồng thực nhận"
                value={formatVnd(report?.realizedPlatformRevenue ?? 0)}
                accentColor={COLORS.sky}
              />
            </View>
            <View style={styles.metricsRow}>
              <MetricCard
                label="VAT dự tính"
                value={formatVnd(report?.estimatedVatPayable ?? 0)}
                accentColor={COLORS.coral}
              />
              <MetricCard
                label="Phải trả đối tác"
                value={formatVnd(report?.remainingPartnerPayable ?? 0)}
                accentColor={COLORS.forest}
              />
            </View>
            <View style={styles.card}>
              <Text style={styles.cardTitle}>
                Cân đối Sổ cái Kép: {recon?.doubleEntryBalanced ? '✓ CÂN BẰNG' : '⚠ CẦN KIỂM TRA'}
              </Text>
              <Text style={styles.muted}>
                Tổng Debit cổng: {formatVnd(recon?.totalGatewayDebits ?? 0)} • Tổng Credit Escrow:{' '}
                {formatVnd(recon?.totalEscrowCredits ?? 0)}
              </Text>
              <Text style={styles.muted}>
                Quy tắc hoa hồng đang áp dụng: {rules.length}
              </Text>
            </View>
          </>
        ) : null}

        {subTab === 'SETTLEMENTS' ? (
          <>
            <View style={styles.card}>
              <Text style={styles.cardTitle}>Mã Ủy nhiệm chi mặc định</Text>
              <TextInput
                value={payoutRef}
                onChangeText={setPayoutRef}
                placeholder="VD: UNC-VCB-20261129 (để trống tự sinh)"
                style={styles.input}
              />
            </View>

            {(report?.pendingPayoutRequests ?? []).map((req) => (
              <View key={req.requestId} style={styles.card}>
                <Text style={styles.cardTitle}>
                  Yêu cầu {req.requestCode} • {req.tenantName}
                </Text>
                <Text style={styles.muted}>
                  Số tiền rút: {formatVnd(req.requestedAmount)} • {req.bankCode} {req.bankAccountNumber}
                </Text>
                <PrimaryButton
                  label={`Giải ngân ${formatVnd(req.requestedAmount)}`}
                  onPress={() => void handleDisburse(req.tenantId, req.requestedAmount, req.tenantName)}
                  variant="coral"
                  compact
                />
              </View>
            ))}

            {(report?.partnerSettlements ?? []).map((row) => (
              <View key={row.tenantId} style={styles.card}>
                <Text style={styles.cardTitle}>{row.tenantName}</Text>
                <Text style={styles.muted}>
                  MST: {row.taxCode} • {row.bankCode} {row.bankAccountNumber}
                </Text>
                <Text style={styles.muted}>
                  Đã giải ngân: {formatVnd(row.alreadyDisbursed)} • Còn phải trả:{' '}
                  {formatVnd(row.remainingPayable)}
                </Text>
                {row.remainingPayable > 0 ? (
                  <PrimaryButton
                    label={`Quyết toán ${formatVnd(row.remainingPayable)}`}
                    onPress={() => void handleDisburse(row.tenantId, row.remainingPayable, row.tenantName)}
                    variant="forest"
                    compact
                  />
                ) : null}
              </View>
            ))}
          </>
        ) : null}

        {subTab === 'ORDERS_VAT' ? (
          <>
            <View style={styles.card}>
              <Text style={styles.cardTitle}>Số hóa đơn điện tử GTGT</Text>
              <TextInput
                value={vatInvoiceNo}
                onChangeText={setVatInvoiceNo}
                placeholder="VD: HDGT-2026-00088 (để trống tự sinh)"
                style={styles.input}
              />
            </View>
            {(report?.orderRows ?? []).slice(0, 25).map((ord) => (
              <View key={ord.reservationId} style={styles.card}>
                <View style={styles.rowBetween}>
                  <Text style={styles.cardTitle}>
                    {ord.orderCode} • {ord.unitNumber}
                  </Text>
                  <Text style={styles.badge}>{ord.status}</Text>
                </View>
                <Text style={styles.muted}>
                  {ord.tenantName} • {ord.customerName} • Tổng: {formatVnd(ord.grossOrderAmount)}
                </Text>
                {ord.needVatInvoice ? (
                  ord.vatInvoiceIssued ? (
                    <Text style={styles.vatOk}>✓ Đã xuất VAT: {ord.vatInvoiceNumber}</Text>
                  ) : ord.bookingId ? (
                    <PrimaryButton
                      label={`Xuất VAT (${ord.vatTaxCode})`}
                      onPress={() =>
                        void handleIssueVat(ord.bookingId!, ord.vatCompanyName, ord.vatTaxCode)
                      }
                      variant="forest"
                      compact
                    />
                  ) : null
                ) : null}
              </View>
            ))}
          </>
        ) : null}

        {subTab === 'LEDGER' ? (
          ledger.map((e) => (
            <View key={e.entryId} style={styles.card}>
              <View style={styles.rowBetween}>
                <Text style={styles.cardTitle}>{e.accountCode}</Text>
                <Text style={styles.badge}>{e.direction}</Text>
              </View>
              <Text style={styles.muted}>
                {e.tenantName} • {e.entryType} • {formatVnd(e.amount)}
              </Text>
              <Text style={styles.muted}>{formatDateTimeVi(e.occurredAt)}</Text>
            </View>
          ))
        ) : null}

        {subTab === 'GATEWAY' ? (
          <>
            <View style={styles.card}>
              <Text style={styles.cardTitle}>Tra cứu &amp; Hoàn tiền VNPAY</Text>
              <TextInput
                value={vnpayTxnRef}
                onChangeText={setVnpayTxnRef}
                placeholder="Mã giao dịch VNP_..."
                autoCapitalize="none"
                style={styles.input}
              />
              <TextInput
                value={vnpayRefundAmt}
                onChangeText={setVnpayRefundAmt}
                placeholder="Số tiền hoàn (VND)"
                keyboardType="numeric"
                style={styles.input}
              />
              <View style={styles.row2}>
                <View style={{ flex: 1 }}>
                  <PrimaryButton label="QueryDR" onPress={() => void handleVnPayQuery()} variant="outline" compact />
                </View>
                <View style={{ flex: 1 }}>
                  <PrimaryButton label="Hoàn tiền VNPAY" onPress={() => void handleVnPayRefund()} variant="danger" compact />
                </View>
              </View>
              {gatewayOutput ? <Text style={styles.gatewayOut}>{gatewayOutput}</Text> : null}
            </View>

            <View style={styles.card}>
              <Text style={styles.cardTitle}>Hàng đợi ngoại lệ VietQR ({vietQrQueue.length})</Text>
              <TextInput
                value={vietQrNote}
                onChangeText={setVietQrNote}
                placeholder="Ghi chú xử lý đối soát..."
                style={styles.input}
              />
              {vietQrQueue.length === 0 ? (
                <Text style={styles.muted}>Không có giao dịch VietQR lệch cần xử lý.</Text>
              ) : (
                vietQrQueue.map((item) => (
                  <View key={item.id} style={styles.subCard}>
                    <Text style={styles.cardTitle}>
                      {item.reference} • {formatVnd(item.amount)}
                    </Text>
                    <Text style={styles.muted}>
                      {item.reason} • {item.content}
                    </Text>
                    <PrimaryButton
                      label="Đánh dấu đã đối soát"
                      onPress={() => void handleCloseVietQr(item.id)}
                      variant="forest"
                      compact
                    />
                  </View>
                ))
              )}
            </View>
          </>
        ) : null}
      </ScrollView>
    </View>
  );
};

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: COLORS.canvas },
  tabBar: {
    flexGrow: 0,
    backgroundColor: COLORS.white,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  tabContent: { paddingHorizontal: SPACING.lg, paddingVertical: SPACING.sm, gap: SPACING.sm },
  content: { padding: SPACING.lg, gap: SPACING.md, paddingBottom: 36 },
  metricsRow: { flexDirection: 'row', gap: SPACING.sm },
  row2: { flexDirection: 'row', gap: SPACING.sm },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  card: {
    backgroundColor: COLORS.white,
    borderRadius: RADII.xl,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: SPACING.lg,
    gap: SPACING.sm,
  },
  subCard: {
    backgroundColor: COLORS.surfaceSoft,
    borderRadius: RADII.md,
    padding: SPACING.md,
    gap: SPACING.xs + 2,
  },
  cardTitle: { ...TYPOGRAPHY.sectionTitle, color: COLORS.ink, flex: 1 },
  muted: { fontSize: 12, color: COLORS.muted },
  badge: {
    fontSize: 10.5,
    fontWeight: '800',
    color: COLORS.sky,
    backgroundColor: COLORS.skySoft,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: RADII.pill,
  },
  vatOk: { fontSize: 12, fontWeight: '700', color: COLORS.success },
  gatewayOut: { fontSize: 12.5, fontWeight: '700', color: COLORS.forest },
  input: {
    backgroundColor: COLORS.surfaceSoft,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADII.md,
    paddingHorizontal: SPACING.md,
    paddingVertical: 9,
    fontSize: 13,
    color: COLORS.ink,
  },
  noticeBox: { backgroundColor: COLORS.successBg, borderRadius: RADII.md, padding: SPACING.md },
  noticeText: { fontSize: 12.5, color: COLORS.forest, fontWeight: '600' },
  errorBox: { backgroundColor: COLORS.dangerBg, borderRadius: RADII.md, padding: SPACING.md },
  errorText: { fontSize: 12.5, color: COLORS.danger, fontWeight: '600' },
});

