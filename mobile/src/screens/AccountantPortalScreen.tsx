import React, { useCallback, useEffect, useState } from 'react';
import {
  RefreshControl,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import type {
  AdminCommissionRule,
  AdminLedgerEntry,
  AuthSession,
  CommissionAuditResponse,
  PendingSettlementDispute,
  PlatformRevenueReport,
  ReconciliationSummary,
  PayOsReviewItem,
} from '@/types/domain';
import { mobileApiClient } from '@/services/apiClient';
import { COLORS, RADII, SHADOWS, SPACING, TYPOGRAPHY } from '@/theme';
import { formatDateTimeVi, formatVnd } from '@/utils/formatters';
import { PrimaryButton } from '@/components/common/PrimaryButton';
import { PillChip } from '@/components/common/PillChip';
import { FadeSlideIn, PulseDot } from '@/components/common/MotionPrimitives';

interface AccountantPortalScreenProps {
  session: AuthSession;
}

type AccountantSubTab =
  | 'REVENUE'
  | 'COMMISSION_AUDIT'
  | 'SETTLEMENTS'
  | 'ORDERS_VAT'
  | 'LEDGER'
  | 'GATEWAY';

export const AccountantPortalScreen: React.FC<AccountantPortalScreenProps> = ({ session }) => {
  const { t } = useTranslation();
  const [subTab, setSubTab] = useState<AccountantSubTab>('REVENUE');
  const [report, setReport] = useState<PlatformRevenueReport | null>(null);
  const [commissionAudit, setCommissionAudit] = useState<CommissionAuditResponse | null>(null);
  const [auditPage, setAuditPage] = useState(0);
  const [auditSize, setAuditSize] = useState(50);
  const [auditLoading, setAuditLoading] = useState(false);
  const [auditError, setAuditError] = useState<string | null>(null);
  const [vatLockedByServer, setVatLockedByServer] = useState(false);
  const [recon, setRecon] = useState<ReconciliationSummary | null>(null);
  const [rules, setRules] = useState<AdminCommissionRule[]>([]);
  const [ledger, setLedger] = useState<AdminLedgerEntry[]>([]);
  const [payOsQueue, setPayOsQueue] = useState<PayOsReviewItem[]>([]);
  const [disputes, setDisputes] = useState<PendingSettlementDispute[]>([]);
  const [loading, setLoading] = useState(false);

  const [payoutRef, setPayoutRef] = useState('');
  const [disputeNote, setDisputeNote] = useState('');
  const [vatInvoiceNo, setVatInvoiceNo] = useState('');
  const [payOsNote, setPayOsNote] = useState('');

  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadFinance = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [rep, rec, rul, led, vqr, disp] = await Promise.all([
        mobileApiClient.fetchPlatformRevenueReport(),
        mobileApiClient.getReconciliation(),
        mobileApiClient.fetchCommissionRules(),
        mobileApiClient.fetchLedgerEntries(undefined, 50),
        mobileApiClient.getPayOsReviewQueue(),
        mobileApiClient.listPendingSettlementDisputes().catch(() => []),
      ]);
      setReport(rep);
      setRecon(rec);
      setRules(rul);
      setLedger(led);
      setPayOsQueue(vqr);
      setDisputes(disp);
    } catch (err) {
      setError(err instanceof Error ? err.message : t('accountantPortal.loadFailed'));
    } finally {
      setLoading(false);
    }
  }, [t]);

  useEffect(() => {
    void loadFinance();
  }, [loadFinance]);

  const loadCommissionAudit = useCallback(async () => {
    setAuditLoading(true);
    setAuditError(null);
    try {
      const res = await mobileApiClient.fetchCommissionAudit({ page: auditPage, size: auditSize });
      setCommissionAudit(res);
    } catch (err) {
      setAuditError(err instanceof Error ? err.message : t('accountantPortal.auditLoadFailed'));
    } finally {
      setAuditLoading(false);
    }
  }, [auditPage, auditSize, t]);

  useEffect(() => {
    void loadCommissionAudit();
  }, [loadCommissionAudit]);

  const taxTreatmentStatus =
    commissionAudit?.taxTreatmentStatus ?? report?.taxTreatmentStatus ?? 'NOT_CONFIGURED_REVIEW_REQUIRED';
  const taxTreatmentNote =
    commissionAudit?.taxTreatmentNote ??
    report?.taxTreatmentNote ??
    t('accountantPortal.defaultTaxNote');
  const isTaxUnconfigured =
    vatLockedByServer || taxTreatmentStatus === 'NOT_CONFIGURED_REVIEW_REQUIRED';

  const handleDisburse = async (
    tenantId: string,
    amount: number,
    tenantName: string,
    requestId?: string,
  ) => {
    const ref = payoutRef.trim();
    if (!ref) {
      setError(t('accountantPortal.uncPlaceholder'));
      return;
    }
    setError(null);
    try {
      const res = await mobileApiClient.recordPartnerPayout({
        tenantId,
        amount,
        bankTransferRef: ref,
        requestId,
        settlementPeriodLabel: t('accountantPortal.settlementPeriodLabel'),
      });
      setPayoutRef('');
      setNotice(
        t('accountantPortal.disburseSuccess', {
          amount: formatVnd(res.disbursedAmount),
          tenant: tenantName,
          ref,
        }),
      );
      await loadFinance();
    } catch (err) {
      setError(err instanceof Error ? err.message : t('accountantPortal.disburseFailed'));
    }
  };

  const handleRejectPayout = async (requestId: string, requestCode: string) => {
    setError(null);
    try {
      await mobileApiClient.rejectPayoutRequest(
        requestId,
        payoutRef.trim() || t('accountantPortal.defaultRejectNote'),
      );
      setNotice(t('accountantPortal.rejectPayoutSuccess', { code: requestCode }));
      await loadFinance();
    } catch (err) {
      setError(err instanceof Error ? err.message : t('accountantPortal.rejectPayoutFailed'));
    }
  };

  const handleReleaseDispute = async (reservationId: string) => {
    setError(null);
    try {
      await mobileApiClient.releaseSettlementDispute(
        reservationId,
        disputeNote.trim() || t('accountantPortal.defaultReleaseNote'),
      );
      setDisputeNote('');
      setNotice(t('accountantPortal.releaseDisputeSuccess', { id: reservationId.slice(0, 8) }));
      await loadFinance();
    } catch (err) {
      setError(err instanceof Error ? err.message : t('accountantPortal.releaseDisputeFailed'));
    }
  };

  const handleIssueVat = async (bookingId: string, company: string, taxCode: string) => {
    if (isTaxUnconfigured) {
      setError(t('accountantPortal.vatBlockedTax'));
      return;
    }
    const inv = vatInvoiceNo.trim() || `VAT-${Date.now().toString().slice(-6)}`;
    setError(null);
    try {
      await mobileApiClient.issueVatInvoice(bookingId, {
        invoiceNumber: inv,
        companyName: company,
        taxCode,
      });
      setVatInvoiceNo('');
      setNotice(t('accountantPortal.vatIssuedSuccess', { inv }));
      await loadFinance();
    } catch (err) {
      const msg = err instanceof Error ? err.message : t('accountantPortal.vatIssuedFailed');
      if (/TAX_TREATMENT_NOT_CONFIGURED|409|not configured|ch\u01b0a c\u1ea5u h\u00ecnh/i.test(msg)) {
        setVatLockedByServer(true);
        setError(t('accountantPortal.vatBlockedServer', { msg }));
      } else {
        setError(msg);
      }
    }
  };

  const handleExportCommissionAudit = async () => {
    if (!commissionAudit) return;
    const payload = {
      metadata: {
        tenantId: commissionAudit.tenantId ?? 'ALL',
        fromTime: commissionAudit.fromTime,
        toTime: commissionAudit.toTime,
        page: commissionAudit.page,
        size: commissionAudit.size,
        hasMore: commissionAudit.hasMore,
        totalEntries: commissionAudit.totalEntries,
        journalCount: commissionAudit.journalCount,
        commissionCredits: commissionAudit.commissionCredits,
        commissionDebits: commissionAudit.commissionDebits,
        netCommissionRevenue: commissionAudit.netCommissionRevenue,
        unbalancedJournalCount: commissionAudit.unbalancedJournalCount,
        taxTreatmentStatus: commissionAudit.taxTreatmentStatus,
        taxTreatmentNote: commissionAudit.taxTreatmentNote,
      },
      entries: commissionAudit.entries,
    };
    try {
      await Share.share({
        title: `commission-audit-page-${commissionAudit.page + 1}`,
        message: JSON.stringify(payload, null, 2),
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : t('accountantPortal.exportFailed'));
    }
  };

  const handleClosePayOs = async (id: string) => {
    try {
      await mobileApiClient.closePayOsReview(id, payOsNote.trim() || t('accountantPortal.defaultPayOsNote'));
      setPayOsNote('');
      setNotice(t('accountantPortal.payOsClosed'));
      await loadFinance();
    } catch (err) {
      setError(err instanceof Error ? err.message : t('accountantPortal.payOsCloseFailed'));
    }
  };

  const pendingReqCount = report?.pendingPayoutRequests?.length ?? 0;

  return (
    <View style={styles.root}>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={styles.tabBar}
        contentContainerStyle={styles.tabContent}
      >
        <PillChip label={t('accountantPortal.tabRevenue')} active={subTab === 'REVENUE'} onPress={() => setSubTab('REVENUE')} />
        <PillChip
          label={t('accountantPortal.tabAudit')}
          active={subTab === 'COMMISSION_AUDIT'}
          onPress={() => setSubTab('COMMISSION_AUDIT')}
        />
        <PillChip
          label={t('accountantPortal.tabSettlements', { count: pendingReqCount })}
          active={subTab === 'SETTLEMENTS'}
          onPress={() => setSubTab('SETTLEMENTS')}
        />
        <PillChip label={t('accountantPortal.tabOrdersVat')} active={subTab === 'ORDERS_VAT'} onPress={() => setSubTab('ORDERS_VAT')} />
        <PillChip label={t('accountantPortal.tabLedger')} active={subTab === 'LEDGER'} onPress={() => setSubTab('LEDGER')} />
        <PillChip
          label={t('accountantPortal.tabGateway', { count: payOsQueue.length })}
          active={subTab === 'GATEWAY'}
          onPress={() => setSubTab('GATEWAY')}
        />
      </ScrollView>

      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={loading} onRefresh={() => void loadFinance()} />}
      >
        {/* Executive Treasury Header */}
        <FadeSlideIn delay={0} distance={10}>
          <View style={styles.commandHero}>
            <View style={styles.rowBetween}>
              <View style={styles.rolePill}>
                <PulseDot color={recon?.doubleEntryBalanced ? COLORS.mint : '#FDBA74'} size={7} />
                <Text style={styles.rolePillText}>{t('accountantPortal.heroRole')}</Text>
              </View>
              <View
                style={[
                  styles.balanceBadge,
                  !recon?.doubleEntryBalanced && { backgroundColor: '#FEE2E2' },
                ]}
              >
                <Text
                  style={[
                    styles.balanceBadgeText,
                    !recon?.doubleEntryBalanced && { color: COLORS.danger },
                  ]}
                >
                  {recon?.doubleEntryBalanced ? t('accountantPortal.balancedBadge') : t('accountantPortal.reviewBadge')}
                </Text>
              </View>
            </View>

            <View style={styles.heroGridRow}>
              <View style={styles.heroStatCell}>
                <Text style={styles.heroStatLbl}>{t('accountantPortal.heroGmv')}</Text>
                <Text style={styles.heroStatValMint}>
                  {formatVnd(report?.grossMerchandiseValue ?? 0)}
                </Text>
              </View>
              <View style={styles.heroStatCell}>
                <Text style={styles.heroStatLbl}>{t('accountantPortal.heroRealized')}</Text>
                <Text style={styles.heroStatValWhite}>
                  {formatVnd(report?.realizedPlatformRevenue ?? 0)}
                </Text>
              </View>
            </View>

            <View style={styles.heroGridRow}>
              <View style={styles.heroStatCell}>
                <Text style={styles.heroStatLbl}>
                  {isTaxUnconfigured ? t('accountantPortal.heroTaxUnconfiguredLabel') : t('accountantPortal.heroVatEstLabel')}
                </Text>
                <Text style={styles.heroStatValCoral}>
                  {isTaxUnconfigured ? t('accountantPortal.unconfiguredVal') : formatVnd(report?.estimatedVatPayable ?? 0)}
                </Text>
              </View>
              <View style={styles.heroStatCell}>
                <Text style={styles.heroStatLbl}>{t('accountantPortal.heroPayable')}</Text>
                <Text style={styles.heroStatValMint}>
                  {formatVnd(report?.remainingPartnerPayable ?? 0)}
                </Text>
              </View>
            </View>
          </View>
        </FadeSlideIn>

        {notice ? (
          <View style={styles.noticeBox}>
            <Ionicons name="checkmark-circle" size={18} color={COLORS.forest} />
            <Text style={styles.noticeText}>{notice}</Text>
          </View>
        ) : null}
        {error ? (
          <View style={styles.errorBox}>
            <Ionicons name="alert-circle" size={18} color={COLORS.danger} />
            <Text style={styles.errorText}>{error}</Text>
          </View>
        ) : null}

        {subTab === 'REVENUE' ? (
          <FadeSlideIn delay={50} distance={10}>
            <View style={styles.card}>
              <View style={styles.iconTitleRow}>
                <View style={styles.forestIconBadge}>
                  <Ionicons name="shield-checkmark-outline" size={17} color={COLORS.forest} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.cardTitle}>
                    {t('accountantPortal.reconTitle', {
                      status: recon?.doubleEntryBalanced
                        ? t('accountantPortal.reconBalanced')
                        : t('accountantPortal.reconNeedsReview'),
                    })}
                  </Text>
                  <Text style={styles.muted}>{t('accountantPortal.reconSub')}</Text>
                </View>
              </View>

              <View style={styles.reconGrid}>
                <View style={styles.reconCell}>
                  <Text style={styles.muted}>{t('accountantPortal.totalDebitLabel')}</Text>
                  <Text style={styles.reconVal}>{formatVnd(recon?.totalGatewayDebits ?? 0)}</Text>
                </View>
                <View style={styles.reconCell}>
                  <Text style={styles.muted}>{t('accountantPortal.totalCreditLabel')}</Text>
                  <Text style={styles.reconVal}>{formatVnd(recon?.totalEscrowCredits ?? 0)}</Text>
                </View>
              </View>

              <View style={styles.rulesPillRow}>
                <Ionicons name="calculator-outline" size={15} color={COLORS.sky} />
                <Text style={styles.rulesPillText}>
                  {t('accountantPortal.commissionRulesSummary', { count: rules.length })}
                </Text>
              </View>
              {isTaxUnconfigured ? (
                <Text style={styles.muted}>
                  {t('accountantPortal.legacyTaxHint', {
                    note: taxTreatmentNote,
                    amount: formatVnd(report?.estimatedVatPayable ?? 0),
                  })}
                </Text>
              ) : null}
            </View>
          </FadeSlideIn>
        ) : null}

        {subTab === 'COMMISSION_AUDIT' ? (
          <>
            <View style={styles.card}>
              <Text style={styles.cardTitle}>{t('accountantPortal.auditCardTitle')}</Text>
              <Text style={styles.muted}>
                {t('accountantPortal.auditCardDesc')}
              </Text>
              <View style={styles.taxNoticeBox}>
                <Text style={styles.taxNoticeTitle}>{t('accountantPortal.taxStatusLine', { status: taxTreatmentStatus })}</Text>
                <Text style={styles.muted}>{taxTreatmentNote}</Text>
              </View>

              {auditError ? (
                <View style={styles.errorBox}>
                  <Text style={styles.errorText}>{auditError}</Text>
                </View>
              ) : null}

              {commissionAudit ? (
                <>
                  <View style={styles.reconGrid}>
                    <View style={styles.reconCell}>
                      <Text style={styles.muted}>Credits</Text>
                      <Text style={[styles.reconVal, { color: COLORS.forest }]}>
                        {formatVnd(commissionAudit.commissionCredits)}
                      </Text>
                    </View>
                    <View style={styles.reconCell}>
                      <Text style={styles.muted}>Debits</Text>
                      <Text style={[styles.reconVal, { color: COLORS.coral }]}>
                        {formatVnd(commissionAudit.commissionDebits)}
                      </Text>
                    </View>
                    <View style={styles.reconCell}>
                      <Text style={styles.muted}>Net (C-D)</Text>
                      <Text style={styles.reconVal}>
                        {formatVnd(commissionAudit.netCommissionRevenue)}
                      </Text>
                    </View>
                  </View>

                  <Text style={styles.muted}>
                    {t('accountantPortal.auditSummaryLine', {
                      entries: commissionAudit.totalEntries,
                      journals: commissionAudit.journalCount,
                      unbalanced: commissionAudit.unbalancedJournalCount,
                      page: commissionAudit.page + 1,
                      size: commissionAudit.size,
                    })}
                  </Text>

                  <View style={styles.row2}>
                    <View style={{ flex: 1 }}>
                      <PrimaryButton
                        label={t('accountantPortal.prevPage')}
                        onPress={() => setAuditPage((p) => Math.max(0, p - 1))}
                        variant="outline"
                        compact
                        disabled={auditLoading || auditPage <= 0}
                      />
                    </View>
                    <View style={{ flex: 1 }}>
                      <PrimaryButton
                        label={t('accountantPortal.nextPage')}
                        onPress={() => setAuditPage((p) => p + 1)}
                        variant="outline"
                        compact
                        disabled={auditLoading || !commissionAudit.hasMore}
                      />
                    </View>
                  </View>

                  <View style={styles.row2}>
                    <View style={{ flex: 1 }}>
                      <PrimaryButton
                        label={auditLoading ? t('accountantPortal.loadingBtn') : t('accountantPortal.reloadAudit')}
                        onPress={() => void loadCommissionAudit()}
                        variant="outline"
                        compact
                        disabled={auditLoading}
                      />
                    </View>
                    <View style={{ flex: 1 }}>
                      <PrimaryButton
                        label={t('accountantPortal.exportAudit')}
                        onPress={() => void handleExportCommissionAudit()}
                        variant="forest"
                        compact
                      />
                    </View>
                  </View>
                </>
              ) : (
                <Text style={styles.muted}>
                  {auditLoading ? t('accountantPortal.loadingAudit') : t('accountantPortal.noAuditData')}
                </Text>
              )}
            </View>

            {(commissionAudit?.entries ?? []).map((entry, idx) => {
              const isLegacy = entry.commissionSnapshotStatus !== 'FROZEN_BOOKING_SNAPSHOT';
              const isCredit = entry.direction.toUpperCase() === 'CREDIT';
              return (
                <FadeSlideIn key={entry.ledgerEntryId} delay={Math.min(idx * 20, 140)} distance={6}>
                  <View
                    style={[
                      styles.accentCard,
                      { borderLeftColor: isCredit ? COLORS.forest : COLORS.coral },
                    ]}
                  >
                    <View style={styles.rowBetween}>
                      <Text style={styles.subCardTitle}>{entry.eventType}</Text>
                      <Text style={styles.badge}>{entry.direction}</Text>
                    </View>
                    <Text style={styles.ledgerAmt}>{formatVnd(entry.amount)}</Text>
                    <Text style={styles.muted}>
                      {t('accountantPortal.recognizedLine', {
                        time: formatDateTimeVi(entry.recognizedAt),
                        status: entry.commissionSnapshotStatus,
                      })}
                    </Text>
                    <Text style={styles.muted}>
                      {!isLegacy && entry.commissionBasisAmount != null && entry.commissionRatePct != null
                        ? `Basis: ${formatVnd(entry.commissionBasisAmount)} • Rate: ${entry.commissionRatePct}%`
                        : 'Basis / Rate: Legacy / Unknown'}
                    </Text>
                    <Text style={styles.muted}>
                      {t('accountantPortal.taxJournalLine', {
                        tax: entry.taxTreatmentCode,
                        id: entry.journalId.slice(0, 8),
                      })}
                    </Text>
                  </View>
                </FadeSlideIn>
              );
            })}
          </>
        ) : null}

        {subTab === 'SETTLEMENTS' ? (
          <>
            <FadeSlideIn delay={40} distance={10}>
              <View style={styles.card}>
                <View style={styles.iconTitleRow}>
                  <View style={styles.coralIconBadge}>
                    <Ionicons name="document-text-outline" size={17} color={COLORS.coral} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.cardTitle}>{t('accountantPortal.uncTitle')}</Text>
                    <Text style={styles.muted}>{t('accountantPortal.uncSub')}</Text>
                  </View>
                </View>
                <TextInput
                  value={payoutRef}
                  onChangeText={setPayoutRef}
                  placeholder={t('accountantPortal.uncPlaceholder')}
                  style={styles.input}
                />
              </View>
            </FadeSlideIn>

            {(report?.pendingPayoutRequests ?? []).map((req, idx) => (
              <FadeSlideIn key={req.requestId} delay={Math.min(idx * 35, 180)} distance={8}>
                <View style={[styles.accentCard, { borderLeftColor: COLORS.coral }]}>
                  <View style={styles.rowBetween}>
                    <Text style={styles.cardTitle}>
                      {t('accountantPortal.payoutReqTitle', { code: req.requestCode, tenant: req.tenantName })}
                    </Text>
                    <Text style={styles.amountBadge}>{formatVnd(req.requestedAmount)}</Text>
                  </View>
                  <Text style={styles.muted}>
                    {t('accountantPortal.receivingBankLine', { bank: req.bankCode, acct: req.bankAccountNumber })}
                  </Text>
                  <View style={styles.row2}>
                    <View style={{ flex: 1.2 }}>
                      <PrimaryButton
                        label={t('accountantPortal.disburseBtn', { amount: formatVnd(req.requestedAmount) })}
                        onPress={() =>
                          void handleDisburse(
                            req.tenantId,
                            req.requestedAmount,
                            req.tenantName,
                            req.requestId,
                          )
                        }
                        variant="coral"
                        compact
                      />
                    </View>
                    <View style={{ flex: 0.9 }}>
                      <PrimaryButton
                        label={t('accountantPortal.rejectReqBtn')}
                        onPress={() => void handleRejectPayout(req.requestId, req.requestCode)}
                        variant="outline"
                        compact
                      />
                    </View>
                  </View>
                </View>
              </FadeSlideIn>
            ))}

            {disputes.length > 0 ? (
              <FadeSlideIn delay={90} distance={8}>
                <View style={[styles.accentCard, { borderLeftColor: COLORS.danger }]}>
                  <Text style={styles.cardTitle}>
                    {t('accountantPortal.disputesHeading', { count: disputes.length })}
                  </Text>
                  <TextInput
                    value={disputeNote}
                    onChangeText={setDisputeNote}
                    placeholder={t('accountantPortal.disputeNotePlaceholder')}
                    style={styles.input}
                  />
                  {disputes.map((d) => (
                    <View key={d.reservationId} style={styles.subCard}>
                      <Text style={styles.subCardTitle}>
                        {t('accountantPortal.disputeOrderTitle', { id: d.reservationId.slice(0, 8) })}
                      </Text>
                      <Text style={styles.muted}>
                        {t('accountantPortal.disputeReasonLine', {
                          reason: d.reason,
                          time: formatDateTimeVi(d.openedAt),
                        })}
                      </Text>
                      <PrimaryButton
                        label={t('accountantPortal.releaseDisputeBtn')}
                        onPress={() => void handleReleaseDispute(d.reservationId)}
                        variant="forest"
                        compact
                      />
                    </View>
                  ))}
                </View>
              </FadeSlideIn>
            ) : null}

            {(report?.partnerSettlements ?? []).map((row, idx) => (
              <FadeSlideIn key={row.tenantId} delay={Math.min(idx * 30, 180)} distance={8}>
                <View style={[styles.accentCard, { borderLeftColor: COLORS.forest }]}>
                  <View style={styles.rowBetween}>
                    <Text style={styles.cardTitle}>{row.tenantName}</Text>
                    <Text style={styles.badge}>
                      {row.remainingPayable > 0
                        ? t('accountantPortal.statusPendingSettlement')
                        : t('accountantPortal.statusSettled')}
                    </Text>
                  </View>
                  <Text style={styles.muted}>
                    MST: {row.taxCode} • {row.bankCode} {row.bankAccountNumber}
                  </Text>
                  <View style={styles.reconGrid}>
                    <View style={styles.reconCell}>
                      <Text style={styles.muted}>{t('accountantPortal.alreadyDisbursedLabel')}</Text>
                      <Text style={styles.reconVal}>{formatVnd(row.alreadyDisbursed)}</Text>
                    </View>
                    <View style={styles.reconCell}>
                      <Text style={styles.muted}>{t('accountantPortal.remainingPayableLabel')}</Text>
                      <Text
                        style={[
                          styles.reconVal,
                          { color: row.remainingPayable > 0 ? COLORS.coral : COLORS.forest },
                        ]}
                      >
                        {formatVnd(row.remainingPayable)}
                      </Text>
                    </View>
                  </View>
                  {row.remainingPayable > 0 ? (
                    <PrimaryButton
                      label={t('accountantPortal.settleBtn', { amount: formatVnd(row.remainingPayable) })}
                      onPress={() => void handleDisburse(row.tenantId, row.remainingPayable, row.tenantName)}
                      variant="forest"
                      compact
                    />
                  ) : null}
                </View>
              </FadeSlideIn>
            ))}
          </>
        ) : null}

        {subTab === 'ORDERS_VAT' ? (
          <>
            <View style={styles.card}>
              <Text style={styles.cardTitle}>{t('accountantPortal.vatCardTitle')}</Text>
              {isTaxUnconfigured ? (
                <View style={styles.taxNoticeBox}>
                  <Text style={styles.taxNoticeTitle}>{t('accountantPortal.vatLockedNotice')}</Text>
                  <Text style={styles.muted}>{taxTreatmentNote}</Text>
                </View>
              ) : null}
              <TextInput
                editable={!isTaxUnconfigured}
                value={vatInvoiceNo}
                onChangeText={setVatInvoiceNo}
                placeholder={t('accountantPortal.vatPlaceholder')}
                style={styles.input}
              />
            </View>
            {(report?.orderRows ?? []).slice(0, 25).map((ord, idx) => (
              <FadeSlideIn key={ord.reservationId} delay={Math.min(idx * 25, 160)} distance={8}>
                <View style={styles.card}>
                  <View style={styles.rowBetween}>
                    <Text style={styles.cardTitle}>
                      {ord.orderCode} • {ord.unitNumber}
                    </Text>
                    <Text style={styles.badge}>{ord.status}</Text>
                  </View>
                  <Text style={styles.muted}>
                    {t('accountantPortal.orderLine', {
                      tenant: ord.tenantName,
                      customer: ord.customerName,
                      amount: formatVnd(ord.grossOrderAmount),
                    })}
                  </Text>
                  {ord.needVatInvoice ? (
                    ord.vatInvoiceIssued ? (
                      <View style={styles.vatIssuedPill}>
                        <Ionicons name="checkmark-circle" size={14} color={COLORS.forest} />
                        <Text style={styles.vatOk}>{t('accountantPortal.vatIssuedTag', { num: ord.vatInvoiceNumber })}</Text>
                      </View>
                    ) : ord.bookingId ? (
                      <PrimaryButton
                        label={
                          isTaxUnconfigured
                            ? t('accountantPortal.vatLockedBtn')
                            : t('accountantPortal.issueVatBtn', { taxCode: ord.vatTaxCode })
                        }
                        disabled={isTaxUnconfigured}
                        onPress={() =>
                          void handleIssueVat(ord.bookingId!, ord.vatCompanyName, ord.vatTaxCode)
                        }
                        variant="forest"
                        compact
                      />
                    ) : null
                  ) : null}
                </View>
              </FadeSlideIn>
            ))}
          </>
        ) : null}

        {subTab === 'LEDGER' ? (
          ledger.map((e, idx) => {
            const isCredit = e.direction.toUpperCase() === 'CREDIT';
            return (
              <FadeSlideIn key={e.entryId} delay={Math.min(idx * 20, 150)} distance={6}>
                <View
                  style={[
                    styles.accentCard,
                    { borderLeftColor: isCredit ? COLORS.forest : COLORS.coral },
                  ]}
                >
                  <View style={styles.rowBetween}>
                    <Text style={styles.cardTitle}>{e.accountCode}</Text>
                    <View
                      style={[
                        styles.dirBadge,
                        { backgroundColor: isCredit ? COLORS.mint : '#FFEDD5' },
                      ]}
                    >
                      <Text
                        style={[
                          styles.dirBadgeText,
                          { color: isCredit ? COLORS.forest : COLORS.coral },
                        ]}
                      >
                        {e.direction}
                      </Text>
                    </View>
                  </View>
                  <View style={styles.rowBetween}>
                    <Text style={styles.muted}>
                      {e.tenantName} • {e.entryType}
                    </Text>
                    <Text style={styles.ledgerAmt}>{formatVnd(e.amount)}</Text>
                  </View>
                  <Text style={styles.muted}>{formatDateTimeVi(e.occurredAt)}</Text>
                </View>
              </FadeSlideIn>
            );
          })
        ) : null}

        {subTab === 'GATEWAY' ? (
          <>
            <FadeSlideIn delay={80} distance={10}>
              <View style={styles.card}>
                <Text style={styles.cardTitle}>{t('accountantPortal.payOsQueueTitle', { count: payOsQueue.length })}</Text>
                <Text style={styles.muted}>{t('accountantPortal.payOsNoteOnly')}</Text>
                <TextInput
                  value={payOsNote}
                  onChangeText={setPayOsNote}
                  placeholder={t('accountantPortal.payOsNotePlaceholder')}
                  style={styles.input}
                />
                {payOsQueue.length === 0 ? (
                  <Text style={styles.muted}>{t('accountantPortal.payOsEmpty')}</Text>
                ) : (
                  payOsQueue.map((item) => (
                    <View key={item.id} style={styles.subCard}>
                      <Text style={styles.subCardTitle}>
                        {item.reference} • {formatVnd(item.amount)}
                      </Text>
                      <Text style={styles.muted}>
                        {item.reason} • {item.orderCode}
                      </Text>
                      <PrimaryButton
                        label={t('accountantPortal.markReconciledBtn')}
                        onPress={() => void handleClosePayOs(item.id)}
                        variant="forest"
                        compact
                      />
                    </View>
                  ))
                )}
              </View>
            </FadeSlideIn>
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
  content: { padding: SPACING.lg, gap: SPACING.md, paddingBottom: 40 },
  commandHero: {
    backgroundColor: COLORS.forestDark,
    borderRadius: RADII.xxl,
    padding: SPACING.lg,
    gap: SPACING.sm + 2,
    ...SHADOWS.card,
  },
  rolePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(255,255,255,0.1)',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: RADII.pill,
  },
  rolePillText: { fontSize: 10.5, fontWeight: '800', color: COLORS.mint, letterSpacing: 0.5 },
  balanceBadge: {
    backgroundColor: COLORS.mint,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: RADII.pill,
  },
  balanceBadgeText: { fontSize: 10.5, fontWeight: '900', color: COLORS.forest },
  heroGridRow: { flexDirection: 'row', gap: SPACING.sm },
  heroStatCell: {
    flex: 1,
    backgroundColor: 'rgba(255,255,255,0.08)',
    borderRadius: RADII.lg,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.1)',
    padding: SPACING.md,
    gap: 3,
  },
  heroStatLbl: { fontSize: 11, fontWeight: '700', color: 'rgba(255,255,255,0.72)' },
  heroStatValMint: { fontSize: 16, fontWeight: '900', color: COLORS.mint },
  heroStatValWhite: { fontSize: 16, fontWeight: '900', color: COLORS.white },
  heroStatValCoral: { fontSize: 16, fontWeight: '900', color: '#FDBA74' },
  row2: { flexDirection: 'row', gap: SPACING.sm },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  iconTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  forestIconBadge: {
    width: 34,
    height: 34,
    borderRadius: 12,
    backgroundColor: COLORS.mint,
    alignItems: 'center',
    justifyContent: 'center',
  },
  coralIconBadge: {
    width: 34,
    height: 34,
    borderRadius: 12,
    backgroundColor: '#FFEDD5',
    alignItems: 'center',
    justifyContent: 'center',
  },
  skyIconBadge: {
    width: 34,
    height: 34,
    borderRadius: 12,
    backgroundColor: COLORS.skySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  card: {
    backgroundColor: COLORS.white,
    borderRadius: RADII.xl,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: SPACING.lg,
    gap: SPACING.sm,
    ...SHADOWS.card,
  },
  accentCard: {
    backgroundColor: COLORS.white,
    borderRadius: RADII.xl,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderLeftWidth: 4,
    padding: SPACING.lg,
    gap: SPACING.sm,
    ...SHADOWS.soft,
  },
  subCard: {
    backgroundColor: COLORS.surfaceSoft,
    borderRadius: RADII.md,
    padding: SPACING.md,
    gap: SPACING.xs + 2,
  },
  subCardTitle: { fontSize: 13.5, fontWeight: '800', color: COLORS.ink },
  cardTitle: { ...TYPOGRAPHY.sectionTitle, color: COLORS.ink, flex: 1 },
  muted: { fontSize: 12, color: COLORS.muted },
  reconGrid: {
    flexDirection: 'row',
    backgroundColor: COLORS.surfaceSoft,
    borderRadius: RADII.md,
    padding: SPACING.md,
    gap: SPACING.md,
  },
  reconCell: { flex: 1, gap: 2 },
  reconVal: { fontSize: 14, fontWeight: '900', color: COLORS.ink },
  rulesPillRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: COLORS.skySoft,
    borderRadius: RADII.pill,
    paddingHorizontal: 12,
    paddingVertical: 6,
    alignSelf: 'flex-start',
  },
  rulesPillText: { fontSize: 11.5, fontWeight: '800', color: COLORS.sky },
  amountBadge: {
    fontSize: 12,
    fontWeight: '900',
    color: COLORS.coral,
    backgroundColor: '#FFF7ED',
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: RADII.pill,
  },
  badge: {
    fontSize: 10.5,
    fontWeight: '800',
    color: COLORS.forest,
    backgroundColor: COLORS.mint,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: RADII.pill,
  },
  dirBadge: { paddingHorizontal: 9, paddingVertical: 3, borderRadius: RADII.pill },
  dirBadgeText: { fontSize: 10.5, fontWeight: '900' },
  ledgerAmt: { fontSize: 13.5, fontWeight: '900', color: COLORS.ink },
  vatIssuedPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: COLORS.mint,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: RADII.pill,
    alignSelf: 'flex-start',
  },
  vatOk: { fontSize: 12, fontWeight: '800', color: COLORS.forest },
  taxNoticeBox: {
    backgroundColor: '#FEF3C7',
    borderRadius: RADII.md,
    borderWidth: 1,
    borderColor: '#FDE68A',
    padding: SPACING.sm,
    gap: 3,
  },
  taxNoticeTitle: { fontSize: 12, fontWeight: '800', color: '#92400E' },
  gatewayOutBox: {
    backgroundColor: COLORS.skySoft,
    borderRadius: RADII.md,
    padding: SPACING.md,
    borderWidth: 1,
    borderColor: '#BAE6FD',
  },
  gatewayOut: { fontSize: 12, fontWeight: '700', color: COLORS.sky },
  input: {
    backgroundColor: COLORS.surfaceSoft,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADII.md,
    paddingHorizontal: SPACING.md,
    paddingVertical: 10,
    fontSize: 13,
    color: COLORS.ink,
  },
  noticeBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: COLORS.successBg,
    borderRadius: RADII.md,
    padding: SPACING.md,
  },
  noticeText: { flex: 1, fontSize: 12.5, color: COLORS.forest, fontWeight: '700' },
  errorBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: COLORS.dangerBg,
    borderRadius: RADII.md,
    padding: SPACING.md,
  },
  errorText: { flex: 1, fontSize: 12.5, color: COLORS.danger, fontWeight: '700' },
});
