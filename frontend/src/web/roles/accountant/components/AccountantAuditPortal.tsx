import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { useTranslation } from 'react-i18next';
import {
  AlertTriangle,
  ArrowLeftRight,
  BarChart3,
  Calculator,
  Calendar,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock3,
  Download,
  ExternalLink,
  FileCheck2,
  FileSpreadsheet,
  Landmark,
  Lock,
  Percent,
  PieChart,
  Plus,
  Receipt,
  RefreshCw,
  RotateCcw,
  Scale,
  Search,
  ShieldCheck,
  TrendingUp,
  X,
} from 'lucide-react';
import type {
  AdminAuditLogEntry,
  AdminCommissionRule,
  AdminLedgerEntry,
  AdminTenantOverview,
  AppPageId,
  AuthSession,
  CommissionAuditResponse,
  LessorApplicationRecord,
  OrderRevenueCalcRow,
  PartnerPayoutReceipt,
  PartnerSettlementRow,
  PlatformRevenueReport,
  ReconciliationSummary,
  SportTypeItem,
  PayOsReviewItem,
} from '@shared/types/marketplace';
import { formatVnd, marketplaceApi } from '@shared/api/marketplaceApi';
import { fetchAdminAuditLogsPage, fetchAdminLedgerEntriesPage } from '@shared/api/paginationApi';
import { usePaginatedQuery } from '@shared/hooks/usePaginatedQuery';
import type { AdminHeaderTabId } from '@web/layouts/FairwayHeader';
import { ActionButton, PillSelect } from '@shared/components/ui/FairwayControls';
import { PaginationBar } from '@shared/components/ui/PaginationBar';
import {
  AnimatedVnd,
  DASHBOARD_STAGGER_CONTAINER,
  DASHBOARD_STAGGER_ITEM,
  EXPO_EASE,
  ScrollReveal,
} from '@shared/components/ui/motionPrimitives';
import { PayOsReviewPanel } from './PayOsReviewPanel';
import { CustomerRefundPanel } from './CustomerRefundPanel';
import { ComplaintReviewPanel } from './ComplaintReviewPanel';
import { LegacySettlementDisputePanel } from '@shared/components/complaints/LegacySettlementDisputePanel';

interface AccountantAuditPortalProps {
  session: AuthSession;
  sports: SportTypeItem[];
  controlledTab?: AdminHeaderTabId;
  onSelectTab?: (tab: AdminHeaderTabId) => void;
  onNavigate?: (page: AppPageId) => void;
  onOpenPublicShop?: (providerId: string) => void;
  onLogout?: () => void;
}

type RevenueWorkspaceTab =
  | 'OPERATIONS'
  | 'PARTNER_SETTLEMENT'
  | 'ORDER_REVENUE_SHEET'
  | 'COMMISSION_RULES'
  | 'FINANCE_LEDGER'
  | 'GATEWAY_RECON';

type GatewaySubTab = 'PAYOS' | 'PARTNER_TAX_KYC' | 'AUDIT_TRAIL';

type PeriodPreset = 'TODAY' | '7D' | '30D' | 'ALL' | 'CUSTOM';

function normalizeWorkspaceTab(tab?: AdminHeaderTabId): RevenueWorkspaceTab {
  if (tab === 'PARTNER_SETTLEMENT' || tab === 'LESSOR_INSPECTOR') return 'PARTNER_SETTLEMENT';
  if (tab === 'ORDER_REVENUE_SHEET') return 'ORDER_REVENUE_SHEET';
  if (tab === 'COMMISSION_RULES') return 'COMMISSION_RULES';
  if (tab === 'FINANCE_LEDGER') return 'FINANCE_LEDGER';
  if (tab === 'GATEWAY_RECON' || tab === 'ADMIN_KYC' || tab === 'AUDIT_TRAIL') return 'GATEWAY_RECON';
  return 'OPERATIONS';
}

function formatDateTimeLocale(iso?: string | null, locale = 'vi-VN'): string {
  if (!iso) return '—';
  const ts = Date.parse(iso);
  if (Number.isNaN(ts)) return iso;
  return new Intl.DateTimeFormat(locale, {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Asia/Ho_Chi_Minh',
  }).format(new Date(ts));
}

function formatShortDateLocale(dayIso: string, locale = 'vi-VN'): string {
  if (!dayIso) return '';
  const parsed = new Date(`${dayIso}T00:00:00+07:00`);
  if (!Number.isNaN(parsed.getTime())) {
    return new Intl.DateTimeFormat(locale, {
      day: '2-digit',
      month: '2-digit',
      timeZone: 'Asia/Ho_Chi_Minh',
    }).format(parsed);
  }
  const parts = dayIso.split('-');
  if (parts.length === 3) return `${parts[2]}/${parts[1]}`;
  return dayIso;
}

function prettyJson(raw: string): string {
  if (!raw) return '{}';
  try {
    return JSON.stringify(JSON.parse(raw), null, 2);
  } catch {
    return raw;
  }
}

function buildSmoothCurvePath(points: Array<{ x: number; y: number }>): string {
  if (points.length === 0) return '';
  if (points.length === 1) return `M ${points[0].x} ${points[0].y}`;
  return points.reduce((acc, point, index) => {
    if (index === 0) return `M ${point.x} ${point.y}`;
    const prev = points[index - 1];
    const cx = (prev.x + point.x) / 2;
    return `${acc} C ${cx} ${prev.y}, ${cx} ${point.y}, ${point.x} ${point.y}`;
  }, '');
}

function downloadCsvUtf8(filename: string, headers: string[], rows: Array<Array<string | number>>): void {
  const escapeCell = (val: string | number) => {
    const str = String(val ?? '');
    if (str.includes(',') || str.includes('"') || str.includes('\n')) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };
  const csvContent =
    '\uFEFF' +
    [headers.map(escapeCell).join(','), ...rows.map((r) => r.map(escapeCell).join(','))].join('\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

const ACCOUNT_CODE_LABEL_KEYS: Record<string, { labelKey: string; categoryKey: string }> = {
  GATEWAY_CLEARING: {
    labelKey: 'opsExtra.accountant.portal.accounts.gatewayClearing.label',
    categoryKey: 'opsExtra.accountant.portal.accounts.gatewayClearing.category',
  },
  PLATFORM_ESCROW_LIABILITY: {
    labelKey: 'opsExtra.accountant.portal.accounts.escrowLiability.label',
    categoryKey: 'opsExtra.accountant.portal.accounts.escrowLiability.category',
  },
  PLATFORM_COMMISSION_REVENUE: {
    labelKey: 'opsExtra.accountant.portal.accounts.commissionRevenue.label',
    categoryKey: 'opsExtra.accountant.portal.accounts.commissionRevenue.category',
  },
  VENUE_PAYABLE: {
    labelKey: 'opsExtra.accountant.portal.accounts.venuePayable.label',
    categoryKey: 'opsExtra.accountant.portal.accounts.venuePayable.category',
  },
  CUSTOMER_REFUND_PAYABLE: {
    labelKey: 'opsExtra.accountant.portal.accounts.customerRefundPayable.label',
    categoryKey: 'opsExtra.accountant.portal.accounts.customerRefundPayable.category',
  },
  FORFEITED_DEPOSIT_REVENUE: {
    labelKey: 'opsExtra.accountant.portal.accounts.forfeitedDepositRevenue.label',
    categoryKey: 'opsExtra.accountant.portal.accounts.forfeitedDepositRevenue.category',
  },
};

const RECOGNITION_BADGE_CONFIG: Record<string, { labelKey: string; className: string }> = {
  REALIZED: {
    labelKey: 'opsExtra.accountant.portal.recognition.realized',
    className: 'border-emerald-200 bg-emerald-50 text-emerald-800',
  },
  FORFEIT_REALIZED: {
    labelKey: 'opsExtra.accountant.portal.recognition.forfeitRealized',
    className: 'border-teal-200 bg-teal-50 text-teal-800',
  },
  ACCRUED: {
    labelKey: 'opsExtra.accountant.portal.recognition.accrued',
    className: 'border-amber-200 bg-amber-50 text-amber-800',
  },
  REFUNDED_ZERO: {
    labelKey: 'opsExtra.accountant.portal.recognition.refundedZero',
    className: 'border-slate-200 bg-slate-100 text-slate-600',
  },
  REFUND_PENDING: {
    labelKey: 'opsExtra.accountant.portal.recognition.refundPending',
    className: 'border-amber-200 bg-amber-50 text-amber-800',
  },
  CANCELLED_ZERO: {
    labelKey: 'opsExtra.accountant.portal.recognition.cancelledZero',
    className: 'border-slate-200 bg-slate-100 text-slate-600',
  },
};

const WORKSPACE_TABS: Array<{
  id: RevenueWorkspaceTab;
  headerTab: AdminHeaderTabId;
  labelKey: string;
  shortDescKey: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  {
    id: 'OPERATIONS',
    headerTab: 'OPERATIONS',
    labelKey: 'opsExtra.accountant.portal.tabs.operations.label',
    shortDescKey: 'opsExtra.accountant.portal.tabs.operations.shortDesc',
    icon: BarChart3,
  },
  {
    id: 'PARTNER_SETTLEMENT',
    headerTab: 'PARTNER_SETTLEMENT',
    labelKey: 'opsExtra.accountant.portal.tabs.partnerSettlement.label',
    shortDescKey: 'opsExtra.accountant.portal.tabs.partnerSettlement.shortDesc',
    icon: Landmark,
  },
  {
    id: 'ORDER_REVENUE_SHEET',
    headerTab: 'ORDER_REVENUE_SHEET',
    labelKey: 'opsExtra.accountant.portal.tabs.orderSheet.label',
    shortDescKey: 'opsExtra.accountant.portal.tabs.orderSheet.shortDesc',
    icon: Receipt,
  },
  {
    id: 'COMMISSION_RULES',
    headerTab: 'COMMISSION_RULES',
    labelKey: 'opsExtra.accountant.portal.tabs.commissionRules.label',
    shortDescKey: 'opsExtra.accountant.portal.tabs.commissionRules.shortDesc',
    icon: Percent,
  },
  {
    id: 'FINANCE_LEDGER',
    headerTab: 'FINANCE_LEDGER',
    labelKey: 'opsExtra.accountant.portal.tabs.financeLedger.label',
    shortDescKey: 'opsExtra.accountant.portal.tabs.financeLedger.shortDesc',
    icon: Scale,
  },
  {
    id: 'GATEWAY_RECON',
    headerTab: 'GATEWAY_RECON',
    labelKey: 'opsExtra.accountant.portal.tabs.gatewayRecon.label',
    shortDescKey: 'opsExtra.accountant.portal.tabs.gatewayRecon.shortDesc',
    icon: ArrowLeftRight,
  },
];

export const AccountantAuditPortal: React.FC<AccountantAuditPortalProps> = ({
  session,
  sports,
  controlledTab,
  onSelectTab,
  onOpenPublicShop,
  onLogout,
}) => {
  const { t, i18n } = useTranslation();
  const locale = i18n.resolvedLanguage?.startsWith('en') ? 'en-US' : 'vi-VN';
  const prefersReducedMotion = useReducedMotion();
  const [internalTab, setInternalTab] = useState<RevenueWorkspaceTab>(() =>
    normalizeWorkspaceTab(controlledTab)
  );
  const [gatewaySubTab, setGatewaySubTab] = useState<GatewaySubTab>(() => {
    if (controlledTab === 'ADMIN_KYC') return 'PARTNER_TAX_KYC';
    if (controlledTab === 'AUDIT_TRAIL') return 'AUDIT_TRAIL';
    return 'PAYOS';
  });

  useEffect(() => {
    if (!controlledTab) return;
    setInternalTab(normalizeWorkspaceTab(controlledTab));
    if (controlledTab === 'ADMIN_KYC') setGatewaySubTab('PARTNER_TAX_KYC');
    else if (controlledTab === 'AUDIT_TRAIL') setGatewaySubTab('AUDIT_TRAIL');
  }, [controlledTab]);

  const activeTab = controlledTab ? normalizeWorkspaceTab(controlledTab) : internalTab;

  const selectTab = (tab: RevenueWorkspaceTab, subTab?: GatewaySubTab) => {
    setInternalTab(tab);
    if (subTab) setGatewaySubTab(subTab);
    const matched = WORKSPACE_TABS.find((t) => t.id === tab);
    if (matched && onSelectTab) {
      onSelectTab(matched.headerTab);
    }
  };

  // --- Global Accounting Period & Scope Filters ---
  const [periodPreset, setPeriodPreset] = useState<PeriodPreset>('ALL');
  const [customFromDate, setCustomFromDate] = useState<string>(() => {
    const d = new Date(Date.now() - 30 * 86400_000);
    return d.toISOString().slice(0, 10);
  });
  const [customToDate, setCustomToDate] = useState<string>(() => new Date().toISOString().slice(0, 10));
  const [selectedTenantId, setSelectedTenantId] = useState<string>('ALL');
  const [recognitionViewMode, setRecognitionViewMode] = useState<'REALIZED_PLUS_ACCRUED' | 'STRICT_VAS_REALIZED'>(
    'REALIZED_PLUS_ACCRUED'
  );

  // --- Live Backend State ---
  const [loading, setLoading] = useState<boolean>(true);
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [successBanner, setSuccessBanner] = useState<string | null>(null);

  const [revenueReport, setRevenueReport] = useState<PlatformRevenueReport | null>(null);
  const [commissionAudit, setCommissionAudit] = useState<CommissionAuditResponse | null>(null);
  const [auditPage, setAuditPage] = useState<number>(0);
  const [auditPageSize, setAuditPageSize] = useState<number>(50);
  const [auditLoading, setAuditLoading] = useState<boolean>(false);
  const [auditError, setAuditError] = useState<string | null>(null);
  const [ledgerSubTab, setLedgerSubTab] = useState<'COMMISSION_AUDIT' | 'DOUBLE_ENTRY'>('COMMISSION_AUDIT');
  const [vatLockedByServer, setVatLockedByServer] = useState<boolean>(false);
  const [reconciliation, setReconciliation] = useState<ReconciliationSummary | null>(null);
  const [tenants, setTenants] = useState<AdminTenantOverview[]>([]);
  const [commissionRules, setCommissionRules] = useState<AdminCommissionRule[]>([]);
  const [payOsQueue, setPayOsQueue] = useState<PayOsReviewItem[]>([]);
  const [kycRecords, setKycRecords] = useState<LessorApplicationRecord[]>([]);

  // --- Chart Tooltip State ---
  const [hoveredDayIdx, setHoveredDayIdx] = useState<number | null>(null);

  // --- Partner Settlement Payout Modal State ---
  const [payoutModalPartner, setPayoutModalPartner] = useState<PartnerSettlementRow | null>(null);
  const [payoutRequestId, setPayoutRequestId] = useState<string>();
  const [payoutAmount, setPayoutAmount] = useState<string>('');
  const [payoutBankRef, setPayoutBankRef] = useState<string>('');
  const [rejectingRequestId, setRejectingRequestId] = useState<string | null>(null);
  const [rejectReasonInput, setRejectReasonInput] = useState<string>('');
  const [rejectBusy, setRejectBusy] = useState<boolean>(false);
  const [partialLoadIssues, setPartialLoadIssues] = useState<string[]>([]);
  const [payoutPeriodLabel, setPayoutPeriodLabel] = useState<string>('');
  const [payoutNote, setPayoutNote] = useState<string>('');
  const [payoutSubmitting, setPayoutSubmitting] = useState<boolean>(false);
  const [lastPayoutReceipt, setLastPayoutReceipt] = useState<PartnerPayoutReceipt | null>(null);

  // --- Order Revenue Sheet & VAT Issuance State ---
  const [orderSearch, setOrderSearch] = useState<string>('');
  const [orderRecognitionFilter, setOrderRecognitionFilter] = useState<string>('ALL');
  const [onlyVatOrders, setOnlyVatOrders] = useState<boolean>(false);
  const [orderSheetPage, setOrderSheetPage] = useState(1);
  const [showSimulator, setShowSimulator] = useState<boolean>(false);

  const [vatModalOrder, setVatModalOrder] = useState<OrderRevenueCalcRow | null>(null);
  const [vatInvoiceNumber, setVatInvoiceNumber] = useState<string>('');
  const [vatCompanyInput, setVatCompanyInput] = useState<string>('');
  const [vatTaxCodeInput, setVatTaxCodeInput] = useState<string>('');
  const [vatNoteInput, setVatNoteInput] = useState<string>('');
  const [vatSubmitting, setVatSubmitting] = useState<boolean>(false);

  // --- Interactive Revenue Simulator State ---
  const [simMonthlyOrders, setSimMonthlyOrders] = useState<number>(450);
  const [simAvgPrice, setSimAvgPrice] = useState<number>(320000);
  const [simDepositPct, setSimDepositPct] = useState<number>(40);
  const [simForfeitRatePct, setSimForfeitRatePct] = useState<number>(6);
  const [simCommissionPct, setSimCommissionPct] = useState<number>(10);
  const [simBasis, setSimBasis] = useState<'LOCKED_PRICE' | 'COLLECTED_DEPOSIT'>('LOCKED_PRICE');

  // --- Commission Rule Creation State ---
  const [ruleTenantId, setRuleTenantId] = useState<string>('ALL');
  const [ruleSportId, setRuleSportId] = useState<string>('ALL');
  const [ruleRatePercent, setRuleRatePercent] = useState<string>('10');
  const [ruleBasis, setRuleBasis] = useState<'LOCKED_PRICE' | 'COLLECTED_DEPOSIT'>('LOCKED_PRICE');
  const [ruleAppliesForfeit, setRuleAppliesForfeit] = useState<boolean>(true);
  const [ruleEffectiveFrom, setRuleEffectiveFrom] = useState<string>(() =>
    new Date().toISOString().slice(0, 10)
  );
  const [ruleEffectiveTo, setRuleEffectiveTo] = useState<string>(() => {
    const nextYear = new Date();
    nextYear.setFullYear(nextYear.getFullYear() + 1);
    return nextYear.toISOString().slice(0, 10);
  });
  const [ruleSubmitting, setRuleSubmitting] = useState<boolean>(false);

  // --- Ledger Filter State ---
  const [ledgerAccountFilter, setLedgerAccountFilter] = useState<string>('ALL');
  const [ledgerDirectionFilter, setLedgerDirectionFilter] = useState<string>('ALL');
  const [ledgerSearch, setLedgerSearch] = useState<string>('');
  const [debouncedLedgerSearch, setDebouncedLedgerSearch] = useState<string>('');
  const [expandedJournalId, setExpandedJournalId] = useState<string | null>(null);

  // --- KYC & Audit Filter State ---
  const [kycStatusFilter, setKycStatusFilter] = useState<'ALL' | 'PENDING_REVIEW' | 'APPROVED' | 'REJECTED'>('ALL');
  const [auditActionFilter, setAuditActionFilter] = useState<string>('ALL');
  const [debouncedAuditActionFilter, setDebouncedAuditActionFilter] = useState<string>('ALL');
  const [auditSearch, setAuditSearch] = useState<string>('');
  const [debouncedAuditSearch, setDebouncedAuditSearch] = useState<string>('');
  const [expandedAuditId, setExpandedAuditId] = useState<string | null>(null);

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedLedgerSearch(ledgerSearch.trim()), 250);
    return () => window.clearTimeout(timer);
  }, [ledgerSearch]);

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedAuditSearch(auditSearch.trim()), 250);
    return () => window.clearTimeout(timer);
  }, [auditSearch]);

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedAuditActionFilter(auditActionFilter), 250);
    return () => window.clearTimeout(timer);
  }, [auditActionFilter]);

  const ledgerPageQuery = usePaginatedQuery<
    AdminLedgerEntry,
    { tenantId: string; accountCode: string; direction: string; q: string }
  >({
    scopeKey: selectedTenantId,
    enabled: activeTab === 'FINANCE_LEDGER' && ledgerSubTab === 'DOUBLE_ENTRY',
    initialSize: 20,
    filters: {
      tenantId: selectedTenantId,
      accountCode: ledgerAccountFilter,
      direction: ledgerDirectionFilter,
      q: debouncedLedgerSearch,
    },
    fetcher: ({ page, size, filters, signal }) =>
      fetchAdminLedgerEntriesPage({
        page,
        size,
        tenantId: filters.tenantId !== 'ALL' ? filters.tenantId : undefined,
        accountCode: filters.accountCode !== 'ALL' ? filters.accountCode : undefined,
        direction: filters.direction !== 'ALL' ? filters.direction : undefined,
        q: filters.q || undefined,
        signal,
      }),
  });

  const auditLogsPageQuery = usePaginatedQuery<
    AdminAuditLogEntry,
    { tenantId: string; action: string; q: string }
  >({
    scopeKey: selectedTenantId,
    enabled: activeTab === 'GATEWAY_RECON' && gatewaySubTab === 'AUDIT_TRAIL',
    initialSize: 20,
    filters: {
      tenantId: selectedTenantId,
      action: debouncedAuditActionFilter,
      q: debouncedAuditSearch,
    },
    fetcher: ({ page, size, filters, signal }) =>
      fetchAdminAuditLogsPage({
        page,
        size,
        tenantId: filters.tenantId !== 'ALL' ? filters.tenantId : undefined,
        action: filters.action !== 'ALL' ? filters.action : undefined,
        q: filters.q || undefined,
        signal,
      }),
  });

  const ledgerEntries = ledgerPageQuery.items;
  const auditLogs = auditLogsPageQuery.items;

  // Compute ISO range for selected preset
  const computedPeriodRange = useMemo<{ from?: string; to?: string; label: string }>(() => {
    const now = new Date();
    if (periodPreset === 'TODAY') {
      const vietnamDate = new Date(now.getTime() + 7 * 3_600_000).toISOString().slice(0, 10);
      const start = new Date(`${vietnamDate}T00:00:00+07:00`);
      const end = new Date(`${vietnamDate}T23:59:59.999+07:00`);
      return { from: start.toISOString(), to: end.toISOString(), label: t('opsExtra.accountant.portal.periods.today') };
    }
    if (periodPreset === '7D') {
      const start = new Date(now.getTime() - 7 * 86400_000);
      return { from: start.toISOString(), to: now.toISOString(), label: t('opsExtra.accountant.portal.periods.last7d') };
    }
    if (periodPreset === '30D') {
      const start = new Date(now.getTime() - 30 * 86400_000);
      return { from: start.toISOString(), to: now.toISOString(), label: t('opsExtra.accountant.portal.periods.last30d') };
    }
    if (periodPreset === 'CUSTOM' && customFromDate && customToDate) {
      const fromIso = new Date(`${customFromDate}T00:00:00+07:00`).toISOString();
      const toIso = new Date(`${customToDate}T23:59:59+07:00`).toISOString();
      return { from: fromIso, to: toIso, label: `${customFromDate} → ${customToDate}` };
    }
    return { label: t('opsExtra.accountant.portal.periods.allRange') };
  }, [periodPreset, customFromDate, customToDate, t]);

  const loadAllRevenueData = useCallback(
    async (silent = false) => {
      if (silent) setRefreshing(true);
      else setLoading(true);
      setErrorBanner(null);

      const tenantParam = selectedTenantId !== 'ALL' ? selectedTenantId : undefined;

      try {
        const [
          revRes,
          reconRes,
          tenantsRes,
          rulesRes,
          payOsRes,
          kycRes,
        ] = await Promise.allSettled([
          marketplaceApi.fetchPlatformRevenueReportStrict({
            tenantId: tenantParam,
            from: computedPeriodRange.from,
            to: computedPeriodRange.to,
          }),
          marketplaceApi.getReconciliationStrict(
            tenantParam,
            computedPeriodRange.from,
            computedPeriodRange.to
          ),
          marketplaceApi.fetchAdminTenantsStrict(),
          marketplaceApi.fetchAdminCommissionRulesStrict(),
          marketplaceApi.getPayOsReviewQueue(),
          marketplaceApi.listLessorApplicationsStrict(),
        ]);

        if (revRes.status === 'fulfilled') setRevenueReport(revRes.value);
        else setRevenueReport(null);
        if (reconRes.status === 'fulfilled') setReconciliation(reconRes.value);
        else setReconciliation(null);
        if (tenantsRes.status === 'fulfilled') setTenants(tenantsRes.value);
        if (rulesRes.status === 'fulfilled') setCommissionRules(rulesRes.value);
        if (payOsRes.status === 'fulfilled') setPayOsQueue(payOsRes.value);
        if (kycRes.status === 'fulfilled') setKycRecords(kycRes.value);

        if (silent) {
          ledgerPageQuery.refresh();
          auditLogsPageQuery.refresh();
        }

        const failedSections: string[] = [];
        if (reconRes.status === 'rejected') failedSections.push(locale === 'en-US' ? 'reconciliation' : 'đối soát tổng hợp');
        if (tenantsRes.status === 'rejected') failedSections.push(locale === 'en-US' ? 'partners' : 'đối tác');
        if (rulesRes.status === 'rejected') failedSections.push(locale === 'en-US' ? 'commission rules' : 'biểu hoa hồng');
        if (payOsRes.status === 'rejected') failedSections.push('payOS');
        if (kycRes.status === 'rejected') failedSections.push('KYC');
        setPartialLoadIssues(failedSections);

        if (revRes.status === 'rejected') {
          setErrorBanner(
            revRes.reason instanceof Error
              ? revRes.reason.message
              : t('opsExtra.accountant.portal.errors.loadReport')
          );
        }
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [selectedTenantId, computedPeriodRange, t]
  );

  const loadCommissionAudit = useCallback(async () => {
    setAuditLoading(true);
    setAuditError(null);
    const tenantParam = selectedTenantId !== 'ALL' ? selectedTenantId : undefined;
    try {
      const res = await marketplaceApi.fetchCommissionAuditStrict({
        tenantId: tenantParam,
        from: computedPeriodRange.from,
        to: computedPeriodRange.to,
        page: auditPage,
        size: auditPageSize,
      });
      setCommissionAudit(res);
    } catch (err) {
      setAuditError(err instanceof Error ? err.message : t('opsExtra.accountant.portal.errors.loadAudit'));
    } finally {
      setAuditLoading(false);
    }
  }, [selectedTenantId, computedPeriodRange, auditPage, auditPageSize, t]);

  useEffect(() => {
    setAuditPage(0);
  }, [selectedTenantId, computedPeriodRange]);

  useEffect(() => {
    void loadCommissionAudit();
  }, [loadCommissionAudit]);

  useEffect(() => {
    void loadAllRevenueData(false);
  }, [loadAllRevenueData]);

  const taxTreatmentStatus =
    commissionAudit?.taxTreatmentStatus ?? revenueReport?.taxTreatmentStatus ?? 'NOT_CONFIGURED_REVIEW_REQUIRED';
  const taxTreatmentNote =
    commissionAudit?.taxTreatmentNote ??
    revenueReport?.taxTreatmentNote ??
    t('opsExtra.accountant.portal.tax.defaultNote');
  const isTaxUnconfigured =
    vatLockedByServer || taxTreatmentStatus === 'NOT_CONFIGURED_REVIEW_REQUIRED';

  // --- Derived Revenue Figures ---
  const headlineRevenue = useMemo(() => {
    if (!revenueReport) return 0;
    return recognitionViewMode === 'REALIZED_PLUS_ACCRUED'
      ? revenueReport.grossSystemRevenue
      : revenueReport.realizedPlatformRevenue;
  }, [revenueReport, recognitionViewMode]);

  const headlineVat = useMemo(() => {
    if (!revenueReport) return 0;
    return Math.round(headlineRevenue * 10.0 / 110.0);
  }, [revenueReport, headlineRevenue]);

  const headlineNetAfterVat = useMemo(() => {
    return headlineRevenue - headlineVat;
  }, [headlineRevenue, headlineVat]);

  // --- Filtered Orders for Order Revenue Sheet ---
  const filteredOrderRows = useMemo(() => {
    const rows = revenueReport?.orderRows ?? [];
    const q = orderSearch.trim().toLowerCase();
    return rows.filter((r) => {
      if (onlyVatOrders && !r.needVatInvoice && !r.vatInvoiceIssued) return false;
      if (orderRecognitionFilter !== 'ALL' && r.revenueRecognitionState !== orderRecognitionFilter) {
        return false;
      }
      if (q) {
        const hay = `${r.orderCode} ${r.customerName} ${r.customerPhone} ${r.tenantName} ${r.groupName} ${r.vatCompanyName} ${r.vatTaxCode} ${r.vatInvoiceNumber}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [revenueReport, orderSearch, orderRecognitionFilter, onlyVatOrders]);

  const orderSheetPageSize = 50;
  const orderSheetPageCount = Math.max(1, Math.ceil(filteredOrderRows.length / orderSheetPageSize));
  const currentOrderSheetPage = Math.min(orderSheetPage, orderSheetPageCount);
  const visibleOrderRows = filteredOrderRows.slice((currentOrderSheetPage - 1) * orderSheetPageSize, currentOrderSheetPage * orderSheetPageSize);
  useEffect(() => setOrderSheetPage(1), [orderSearch, orderRecognitionFilter, onlyVatOrders]);

  // --- Server-Filtered Ledger Entries (no client-side double-filtering) ---
  const filteredLedgerEntries = ledgerEntries;

  const journalPairsMap = useMemo(() => {
    const map = new Map<string, AdminLedgerEntry[]>();
    for (const item of ledgerEntries) {
      const arr = map.get(item.journalId) ?? [];
      arr.push(item);
      map.set(item.journalId, arr);
    }
    return map;
  }, [ledgerEntries]);

  // --- Simulator Computed Output ---
  const simResult = useMemo(() => {
    const completedRate = Math.max(0, 100 - simForfeitRatePct) / 100;
    const completedOrders = Math.round(simMonthlyOrders * completedRate);
    const forfeitOrders = simMonthlyOrders - completedOrders;

    const gmvCompleted = completedOrders * simAvgPrice;
    const avgDeposit = Math.round((simAvgPrice * simDepositPct) / 100);
    const forfeitPool = forfeitOrders * avgDeposit;
    const totalGmv = gmvCompleted + forfeitPool;
    const onlineCollected = completedOrders * avgDeposit + forfeitPool;

    const basePerCompleted = simBasis === 'LOCKED_PRICE' ? simAvgPrice : avgDeposit;
    const commCompleted = Math.round((completedOrders * basePerCompleted * simCommissionPct) / 100);
    const commForfeit = Math.round((forfeitPool * simCommissionPct) / 100);
    const grossPlatformRev = commCompleted + commForfeit;
    const vat10 = Math.round((grossPlatformRev * 10) / 110);
    const gatewayCost = Math.round(onlineCollected * 0.011);
    const netOperatingProfit = Math.max(0, grossPlatformRev - vat10 - gatewayCost);
    const partnerPayoutFromEscrow = Math.max(0, onlineCollected - grossPlatformRev);
    const partnerDirectAtCounter = Math.max(0, gmvCompleted - completedOrders * avgDeposit);

    return {
      completedOrders,
      forfeitOrders,
      totalGmv,
      onlineCollected,
      commCompleted,
      commForfeit,
      grossPlatformRev,
      vat10,
      gatewayCost,
      netOperatingProfit,
      partnerTotalIncome: partnerPayoutFromEscrow + partnerDirectAtCounter,
      effectiveTakeRate: totalGmv > 0 ? ((grossPlatformRev * 100) / totalGmv).toFixed(2) : '0.00',
    };
  }, [simMonthlyOrders, simAvgPrice, simDepositPct, simForfeitRatePct, simCommissionPct, simBasis]);

  // --- Handlers ---
  const openPartnerPayoutModal = (partner: PartnerSettlementRow) => {
    setPayoutRequestId(undefined);
    setPayoutModalPartner(partner);
    setPayoutAmount(partner.remainingPayable > 0 ? String(partner.remainingPayable) : '');
    setPayoutBankRef('');
    setPayoutPeriodLabel(t('opsExtra.accountant.portal.payout.defaultPeriodLabel', { period: computedPeriodRange.label }));
    setPayoutNote(t('opsExtra.accountant.portal.payout.defaultNote', { tenantName: partner.tenantName }));
  };

  const handleExecutePartnerPayout = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payoutModalPartner) return;
    const numericAmount = Number(payoutAmount.replace(/[^0-9]/g, ''));
    if (!Number.isFinite(numericAmount) || numericAmount < 1000) {
      setErrorBanner(t('opsExtra.accountant.portal.errors.minPayout'));
      return;
    }
    if (!payoutBankRef.trim()) {
      setErrorBanner(t('opsExtra.accountant.portal.errors.missingBankRef'));
      return;
    }

    setPayoutSubmitting(true);
    setErrorBanner(null);
    try {
      const receipt = await marketplaceApi.recordPartnerPayoutStrict({
        tenantId: payoutModalPartner.tenantId,
        amount: numericAmount,
        requestId: payoutRequestId,
        bankTransferRef: payoutBankRef.trim(),
        settlementPeriodLabel: payoutPeriodLabel.trim(),
        note: payoutNote.trim(),
      });
      setLastPayoutReceipt(receipt);
      setPayoutModalPartner(null);
      setSuccessBanner(
        t('opsExtra.accountant.portal.toasts.payoutSuccess', {
          amount: formatVnd(receipt.disbursedAmount),
          tenantName: receipt.tenantName,
          bankRef: receipt.bankTransferRef,
        })
      );
      await loadAllRevenueData(true);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : t('opsExtra.accountant.portal.errors.payoutFailed'));
    } finally {
      setPayoutSubmitting(false);
    }
  };

  const openIssueVatModal = (order: OrderRevenueCalcRow) => {
    const seq = String(Math.floor(100000 + Math.random() * 900000));
    setVatModalOrder(order);
    setVatInvoiceNumber(order.vatInvoiceNumber || `1C26TAA-${seq}`);
    setVatCompanyInput(order.vatCompanyName || order.customerName);
    setVatTaxCodeInput(order.vatTaxCode || '');
    setVatNoteInput(
      t('opsExtra.accountant.portal.vat.defaultNote', {
        orderCode: order.orderCode,
        groupName: order.groupName,
      })
    );
  };

  const handleIssueVatInvoice = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isTaxUnconfigured) {
      setErrorBanner(t('opsExtra.accountant.portal.errors.vatLockedUnconfigured'));
      return;
    }
    if (!vatModalOrder?.bookingId) {
      setErrorBanner(t('opsExtra.accountant.portal.errors.missingBookingIdForVat'));
      return;
    }
    if (!vatInvoiceNumber.trim()) {
      setErrorBanner(t('opsExtra.accountant.portal.errors.missingVatInvoiceNumber'));
      return;
    }
    setVatSubmitting(true);
    setErrorBanner(null);
    try {
      const res = await marketplaceApi.issueOrderVatInvoiceStrict(vatModalOrder.bookingId, {
        invoiceNumber: vatInvoiceNumber.trim(),
        companyName: vatCompanyInput.trim(),
        taxCode: vatTaxCodeInput.trim(),
        note: vatNoteInput.trim(),
      });
      setVatModalOrder(null);
      setSuccessBanner(
        t('opsExtra.accountant.portal.toasts.vatSuccess', {
          invoiceNumber: res.invoiceNumber,
          orderCode: vatModalOrder.orderCode,
        })
      );
      await loadAllRevenueData(true);
    } catch (err) {
      const message = err instanceof Error ? err.message : t('opsExtra.accountant.portal.errors.vatIssueFailed');
      if (/TAX_TREATMENT_NOT_CONFIGURED|409|ch\u01b0a c\u1ea5u h\u00ecnh|not configured/i.test(message)) {
        setVatLockedByServer(true);
        setVatModalOrder(null);
        setErrorBanner(
          t('opsExtra.accountant.portal.errors.taxTreatmentNotConfigured', { message })
        );
      } else {
        setErrorBanner(message);
      }
    } finally {
      setVatSubmitting(false);
    }
  };

  const handleCreateCommissionRule = async (e: React.FormEvent) => {
    e.preventDefault();
    const rate = Number(ruleRatePercent);
    if (!Number.isFinite(rate) || rate < 0 || rate > 100) {
      setErrorBanner(t('opsExtra.accountant.portal.errors.invalidCommissionRate'));
      return;
    }
    setRuleSubmitting(true);
    setErrorBanner(null);
    try {
      await marketplaceApi.createCommissionRuleStrict({
        tenantId: ruleTenantId === 'ALL' ? null : ruleTenantId,
        sportTypeId: ruleSportId === 'ALL' ? null : Number(ruleSportId),
        ratePercent: rate,
        commissionBasis: ruleBasis,
        appliesToForfeit: ruleAppliesForfeit,
        effectiveFrom: new Date(`${ruleEffectiveFrom}T00:00:00Z`).toISOString(),
        effectiveTo: new Date(`${ruleEffectiveTo}T23:59:59Z`).toISOString(),
      });
      setSuccessBanner(
        t('opsExtra.accountant.portal.toasts.ruleCreated', {
          rate,
          basis:
            ruleBasis === 'LOCKED_PRICE'
              ? t('opsExtra.accountant.portal.commissionRules.basisLockedPrice')
              : t('opsExtra.accountant.portal.commissionRules.basisCollectedDeposit'),
        })
      );
      await loadAllRevenueData(true);
    } catch (err) {
      setErrorBanner(
        err instanceof Error
          ? err.message
          : t('opsExtra.accountant.portal.errors.ruleCreateFailed')
      );
    } finally {
      setRuleSubmitting(false);
    }
  };

  // --- CSV Exporters ---
  const exportPlatformSummaryCsv = () => {
    if (!revenueReport) return;
    downloadCsvUtf8(
      `platform-revenue-summary-${new Date().toISOString().slice(0, 10)}.csv`,
      [
        t('opsExtra.accountant.portal.csv.summary.date'),
        t('opsExtra.accountant.portal.csv.summary.ordersCount'),
        t('opsExtra.accountant.portal.csv.summary.grossGmv'),
        t('opsExtra.accountant.portal.csv.summary.onlineCollected'),
        t('opsExtra.accountant.portal.csv.summary.realizedCommission'),
        t('opsExtra.accountant.portal.csv.summary.accruedCommission'),
        t('opsExtra.accountant.portal.csv.summary.totalPlatformRevenue'),
        t('opsExtra.accountant.portal.csv.summary.partnerNet'),
        t('opsExtra.accountant.portal.csv.summary.refundAmount'),
      ],
      revenueReport.dailySeries.map((d) => [
        d.date,
        d.ordersCount,
        d.gmv,
        d.onlineCollected,
        d.realizedCommission,
        d.accruedCommission,
        d.totalPlatformRevenue,
        d.partnerNet,
        d.refundAmount,
      ])
    );
  };

  const exportPartnerSettlementCsv = () => {
    if (!revenueReport) return;
    downloadCsvUtf8(
      `partner-settlement-${new Date().toISOString().slice(0, 10)}.csv`,
      [
        t('opsExtra.accountant.portal.csv.settlement.tenantCode'),
        t('opsExtra.accountant.portal.csv.settlement.tenantName'),
        t('opsExtra.accountant.portal.csv.settlement.taxCode'),
        t('opsExtra.accountant.portal.csv.settlement.bankCode'),
        t('opsExtra.accountant.portal.csv.settlement.bankAccount'),
        t('opsExtra.accountant.portal.csv.settlement.bankHolder'),
        t('opsExtra.accountant.portal.csv.settlement.commissionRate'),
        t('opsExtra.accountant.portal.csv.settlement.commissionBasis'),
        t('opsExtra.accountant.portal.csv.settlement.completedOrders'),
        t('opsExtra.accountant.portal.csv.settlement.confirmedOrders'),
        t('opsExtra.accountant.portal.csv.settlement.cancelledOrders'),
        t('opsExtra.accountant.portal.csv.settlement.grossGmv'),
        t('opsExtra.accountant.portal.csv.settlement.onlineCollected'),
        t('opsExtra.accountant.portal.csv.settlement.customerRefunds'),
        t('opsExtra.accountant.portal.csv.settlement.realizedCommission'),
        t('opsExtra.accountant.portal.csv.settlement.accruedCommission'),
        t('opsExtra.accountant.portal.csv.settlement.grossPartnerPayable'),
        t('opsExtra.accountant.portal.csv.settlement.alreadyDisbursed'),
        t('opsExtra.accountant.portal.csv.settlement.remainingPayable'),
      ],
      revenueReport.partnerSettlements.map((p) => [
        p.tenantCode,
        p.tenantName,
        p.taxCode,
        p.bankCode,
        p.bankAccountNumber,
        p.bankAccountHolder,
        p.commissionRatePct,
        p.commissionBasis,
        p.completedOrders,
        p.confirmedOrders,
        p.cancelledOrNoShowOrders,
        p.grossGmv,
        p.onlineEscrowCollected,
        p.customerRefunds,
        p.realizedCommission,
        p.accruedCommission,
        p.grossPartnerPayable,
        p.alreadyDisbursed,
        p.remainingPayable,
      ])
    );
  };

  const exportOrderSheetCsv = () => {
    downloadCsvUtf8(
      `order-revenue-vat-${new Date().toISOString().slice(0, 10)}.csv`,
      [
        t('opsExtra.accountant.portal.csv.orders.orderCode'),
        t('opsExtra.accountant.portal.csv.orders.slotStart'),
        t('opsExtra.accountant.portal.csv.orders.tenantName'),
        t('opsExtra.accountant.portal.csv.orders.groupName'),
        t('opsExtra.accountant.portal.csv.orders.sportName'),
        t('opsExtra.accountant.portal.csv.orders.customerName'),
        t('opsExtra.accountant.portal.csv.orders.customerPhone'),
        t('opsExtra.accountant.portal.csv.orders.status'),
        t('opsExtra.accountant.portal.csv.orders.recognitionState'),
        t('opsExtra.accountant.portal.csv.orders.lockedPrice'),
        t('opsExtra.accountant.portal.csv.orders.addOnAmount'),
        t('opsExtra.accountant.portal.csv.orders.grossAmount'),
        t('opsExtra.accountant.portal.csv.orders.onlinePaid'),
        t('opsExtra.accountant.portal.csv.orders.counterRemaining'),
        t('opsExtra.accountant.portal.csv.orders.refundAmount'),
        t('opsExtra.accountant.portal.csv.orders.forfeitedAmount'),
        t('opsExtra.accountant.portal.csv.orders.commissionRate'),
        t('opsExtra.accountant.portal.csv.orders.commissionBasis'),
        t('opsExtra.accountant.portal.csv.orders.platformCommission'),
        t('opsExtra.accountant.portal.csv.orders.vatAmount'),
        t('opsExtra.accountant.portal.csv.orders.netPlatformRevenue'),
        t('opsExtra.accountant.portal.csv.orders.partnerNet'),
        t('opsExtra.accountant.portal.csv.orders.paymentProvider'),
        t('opsExtra.accountant.portal.csv.orders.needVatInvoice'),
        t('opsExtra.accountant.portal.csv.orders.vatCompanyName'),
        t('opsExtra.accountant.portal.csv.orders.vatTaxCode'),
        t('opsExtra.accountant.portal.csv.orders.vatInvoiceNumber'),
      ],
      filteredOrderRows.map((o) => [
        o.orderCode,
        formatDateTimeLocale(o.slotStart, locale),
        o.tenantName,
        o.groupName,
        o.sportName,
        o.customerName,
        o.customerPhone,
        o.status,
        o.revenueRecognitionState,
        o.lockedPrice,
        o.addOnAmount,
        o.grossOrderAmount,
        o.onlinePaid,
        o.counterRemaining,
        o.refundAmount,
        o.forfeitedAmount,
        o.commissionRatePct,
        o.commissionBasis,
        o.platformCommissionAmount,
        o.vatComponentAmount,
        o.netPlatformRevenue,
        o.partnerNetAmount,
        o.paymentProvider,
        o.needVatInvoice ? t('opsExtra.accountant.portal.csv.yes') : t('opsExtra.accountant.portal.csv.no'),
        o.vatCompanyName,
        o.vatTaxCode,
        o.vatInvoiceNumber,
      ])
    );
  };

  // --- SVG Chart Geometry for Daily Revenue Series ---
  const chartGeometry = useMemo(() => {
    const series = (revenueReport?.dailySeries ?? []).slice(-14);
    const width = 760;
    const height = 250;
    const padLeft = 52;
    const padRight = 24;
    const padTop = 24;
    const padBottom = 38;
    const plotW = width - padLeft - padRight;
    const plotH = height - padTop - padBottom;

    const maxGmv = Math.max(1, ...series.map((d) => d.gmv));
    const maxComm = Math.max(1, ...series.map((d) => d.totalPlatformRevenue));

    const items = series.map((d, idx) => {
      const step = series.length > 1 ? plotW / (series.length - 1) : 0;
      const x = series.length === 1 ? padLeft + plotW / 2 : padLeft + idx * step;
      const gmvY = padTop + plotH - (d.gmv / maxGmv) * plotH;
      const commTotalH = (d.totalPlatformRevenue / Math.max(maxGmv * 0.35, maxComm)) * (plotH * 0.82);
      const realizedRatio =
        d.totalPlatformRevenue > 0 ? d.realizedCommission / d.totalPlatformRevenue : 1;
      const realizedH = commTotalH * realizedRatio;
      const accruedH = commTotalH - realizedH;
      return {
        ...d,
        x,
        gmvY,
        commTotalH,
        realizedH,
        accruedH,
        barWidth: Math.min(30, Math.max(12, plotW / Math.max(series.length * 1.9, 4))),
      };
    });

    const gmvCurve = buildSmoothCurvePath(items.map((p) => ({ x: p.x, y: p.gmvY })));
    const gmvArea =
      items.length > 1
        ? `${gmvCurve} L ${items[items.length - 1].x} ${padTop + plotH} L ${items[0].x} ${padTop + plotH} Z`
        : '';

    return { width, height, padLeft, padRight, padTop, padBottom, plotW, plotH, maxGmv, items, gmvCurve, gmvArea };
  }, [revenueReport]);

  // --- Donut Slices for System Revenue Composition ---
  const revenueDonut = useMemo(() => {
    const completed = revenueReport?.realizedCompletedCommission ?? 0;
    const forfeit = revenueReport?.realizedForfeitCommission ?? 0;
    const accrued = revenueReport?.accruedConfirmedCommission ?? 0;
    const total = Math.max(1, completed + forfeit + accrued);
    const r = 60;
    const circumference = 2 * Math.PI * r;

    const slices = [
      {
        key: 'completed',
        label: t('opsExtra.accountant.portal.donut.completed'),
        amount: completed,
        color: '#16422C',
        pct: Math.round((completed * 1000) / total) / 10,
      },
      {
        key: 'forfeit',
        label: t('opsExtra.accountant.portal.donut.forfeit'),
        amount: forfeit,
        color: '#0D9488',
        pct: Math.round((forfeit * 1000) / total) / 10,
      },
      {
        key: 'accrued',
        label: t('opsExtra.accountant.portal.donut.accrued'),
        amount: accrued,
        color: '#D97706',
        pct: Math.round((accrued * 1000) / total) / 10,
      },
    ];

    let cumulative = 0;
    const arcs = slices.map((s) => {
      const length = (s.amount / total) * circumference;
      const dashArray = `${length} ${circumference - length}`;
      const dashOffset = -cumulative;
      cumulative += length;
      return { ...s, dashArray, dashOffset };
    });

    return { r, circumference, total: completed + forfeit + accrued, arcs };
  }, [revenueReport, t]);

  const tenantOptions = useMemo(
    () => [
      { value: 'ALL', label: t('opsExtra.accountant.portal.allTenantsOption') },
      ...tenants.map((tenant) => ({ value: tenant.id, label: `${tenant.name} (${tenant.commissionRatePercent}%)` })),
    ],
    [tenants, t]
  );

  const isEn = locale === 'en-US';
  const ledgerBalanceState: boolean | null =
    revenueReport?.doubleEntryBalanced ?? reconciliation?.doubleEntryBalanced ?? null;

  useEffect(() => {
    if (!payoutModalPartner && !vatModalOrder) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        if (payoutModalPartner && !payoutSubmitting) setPayoutModalPartner(null);
        if (vatModalOrder && !vatSubmitting) setVatModalOrder(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [payoutModalPartner, payoutSubmitting, vatModalOrder, vatSubmitting]);

  return (
    <section id="command-center" className="py-10 sm:py-12 text-[#0F172A]">
      <div className="mx-auto max-w-[1420px] px-4 sm:px-8 space-y-6">
        {/* ===================================================================== */}
        {/* 1. FULL-WIDTH EXECUTIVE HERO BANNER (MATCHING LESSOR & ADMIN PORTALS) */}
        {/* ===================================================================== */}
        <motion.div
          initial={prefersReducedMotion ? false : { opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.38, ease: EXPO_EASE }}
          className="relative overflow-hidden rounded-[28px] border border-[#16422C]/20 bg-gradient-to-br from-[#0B2218] via-[#123524] to-[#0F172A] p-6 sm:p-8 text-white shadow-[0_24px_60px_rgba(6,23,16,0.22)]"
        >
          <div
            className="pointer-events-none absolute -right-24 -top-24 h-72 w-72 rounded-full bg-[#84CC16]/12 blur-3xl"
            aria-hidden="true"
          />

          <div className="relative z-10 flex flex-col gap-5 xl:flex-row xl:items-center xl:justify-between">
            <div className="space-y-2.5">
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded-full bg-[#E7F7D4] px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-[#16422C]">
                  {t('opsExtra.accountant.portal.hero.badge')}
                </span>
                <span
                  className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[11px] font-medium ${
                    ledgerBalanceState === true
                      ? 'border-white/20 bg-white/10 text-emerald-100'
                      : ledgerBalanceState === false
                        ? 'border-amber-300/40 bg-amber-500/20 text-amber-100'
                        : 'border-white/20 bg-slate-900/40 text-slate-200'
                  }`}
                >
                  {ledgerBalanceState === true
                    ? t('opsExtra.accountant.portal.hero.ledgerBalanced')
                    : ledgerBalanceState === false
                      ? t('opsExtra.accountant.portal.hero.ledgerUnbalanced')
                      : isEn
                        ? 'Ledger sync pending'
                        : 'Chờ đồng bộ sổ cái'}
                </span>
                <span className="rounded-full border border-white/15 bg-black/25 px-3 py-1 text-[11px] text-white/80">
                  {t('opsExtra.accountant.portal.hero.sessionUser', { username: session.username })}
                </span>
                {revenueReport?.queryExecutionMs !== undefined && (
                  <span className="rounded-full border border-emerald-300/30 bg-emerald-400/15 px-3 py-1 text-[11px] font-semibold text-emerald-100 tabular-nums">
                    DB CTE: {revenueReport.queryExecutionMs}ms
                  </span>
                )}
              </div>

              <h1 className="text-2xl sm:text-[32px] font-bold tracking-[-0.025em] leading-tight text-white">
                {t('opsExtra.accountant.portal.hero.title')}
              </h1>
              <p className="max-w-3xl text-xs sm:text-sm text-emerald-100/85">
                {t('opsExtra.accountant.portal.hero.grossRevenueLabel')}{' '}
                <strong className="text-white tabular-nums">
                  {revenueReport ? formatVnd(revenueReport.grossSystemRevenue) : '—'}
                </strong>{' '}
                ({isEn ? 'Take-rate' : 'Tỷ lệ thu'}{' '}
                <strong className="tabular-nums">
                  {revenueReport ? `${revenueReport.effectiveTakeRatePct}%` : '—'}
                </strong>
                ) • {t('opsExtra.accountant.portal.hero.taxLabel')}{' '}
                <strong className="text-amber-200 tabular-nums">
                  {!revenueReport
                    ? '—'
                    : isTaxUnconfigured
                      ? t('opsExtra.accountant.portal.tax.unconfigured')
                      : formatVnd(headlineVat)}
                </strong>{' '}
                • {t('opsExtra.accountant.portal.hero.payableLabel')}{' '}
                <strong className="text-amber-200 tabular-nums">
                  {revenueReport ? formatVnd(revenueReport.remainingPartnerPayable) : '—'}
                </strong>
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
              <button
                type="button"
                onClick={exportPlatformSummaryCsv}
                disabled={!revenueReport}
                className="inline-flex min-h-11 items-center gap-1.5 rounded-full border border-white/25 bg-white/10 px-4 py-2 text-xs font-semibold text-white hover:bg-white/20 transition disabled:opacity-50 cursor-pointer"
              >
                <Download className="h-3.5 w-3.5" />
                {t('opsExtra.accountant.portal.actions.exportPeriodCsv')}
              </button>

              <button
                type="button"
                onClick={() => void loadAllRevenueData(true)}
                disabled={refreshing}
                className="inline-flex min-h-11 items-center gap-1.5 rounded-full bg-[#E7F7D4] px-4 py-2 text-xs font-bold text-[#16422C] hover:bg-white transition disabled:opacity-60 cursor-pointer"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} />
                {refreshing
                  ? t('opsExtra.accountant.portal.actions.recalculating')
                  : t('opsExtra.accountant.portal.actions.recalculateDb')}
              </button>

              {onLogout && (
                <button
                  type="button"
                  onClick={onLogout}
                  className="inline-flex min-h-11 items-center rounded-full border border-white/25 bg-black/20 px-4 py-2 text-xs font-semibold text-white hover:bg-black/35 transition cursor-pointer"
                >
                  {t('opsExtra.accountant.portal.actions.logout')}
                </button>
              )}
            </div>
          </div>

          {/* Global Accounting Period & Partner Scope Filter Strip */}
          <div className="relative z-10 mt-5 flex flex-col gap-3 rounded-2xl border border-white/12 bg-black/20 p-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="mr-1 inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-200">
                <Calendar className="h-3.5 w-3.5" />
                {t('opsExtra.accountant.portal.filters.periodLabel')}
              </span>
              {(
                [
                  { id: 'TODAY', label: t('opsExtra.accountant.portal.periods.today') },
                  { id: '7D', label: t('opsExtra.accountant.portal.periods.short7d') },
                  { id: '30D', label: t('opsExtra.accountant.portal.periods.short30d') },
                  { id: 'ALL', label: t('opsExtra.accountant.portal.periods.all') },
                  { id: 'CUSTOM', label: t('opsExtra.accountant.portal.periods.custom') },
                ] as Array<{ id: PeriodPreset; label: string }>
              ).map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setPeriodPreset(p.id)}
                  className={`rounded-full px-3 py-1 text-xs font-semibold transition-all cursor-pointer ${
                    periodPreset === p.id
                      ? 'bg-white text-[#16422C] shadow-xs'
                      : 'bg-white/10 text-white/85 hover:bg-white/20'
                  }`}
                >
                  {p.label}
                </button>
              ))}

              {periodPreset === 'CUSTOM' && (
                <div className="flex flex-wrap items-center gap-1.5 ml-1">
                  <input
                    type="date"
                    value={customFromDate}
                    onChange={(e) => setCustomFromDate(e.target.value)}
                    className="rounded-xl border border-white/20 bg-white/95 px-2.5 py-1 text-xs font-medium text-[#0F172A]"
                  />
                  <span className="text-xs text-emerald-200">→</span>
                  <input
                    type="date"
                    value={customToDate}
                    onChange={(e) => setCustomToDate(e.target.value)}
                    className="rounded-xl border border-white/20 bg-white/95 px-2.5 py-1 text-xs font-medium text-[#0F172A]"
                  />
                </div>
              )}
            </div>

            <div className="min-w-[240px] rounded-full bg-white px-1 py-0.5 text-[#0F172A]">
              <PillSelect
                value={selectedTenantId}
                onChange={setSelectedTenantId}
                options={tenantOptions}
                ariaLabel={t('opsExtra.accountant.portal.filters.tenantScopeAria')}
              />
            </div>
          </div>
        </motion.div>

        {/* Status Banners */}
        <AnimatePresence>
          {errorBanner && (
            <motion.div
              role="alert"
              initial={{ opacity: 0, y: -8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              className="flex items-center justify-between gap-3 rounded-2xl border border-rose-200 bg-rose-50 px-5 py-3 text-xs sm:text-sm text-rose-800 shadow-xs"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <AlertTriangle className="h-4 w-4 shrink-0 text-rose-600" />
                <span className="break-words">{errorBanner}</span>
              </div>
              <button
                type="button"
                aria-label={t('opsExtra.accountant.portal.common.close')}
                onClick={() => setErrorBanner(null)}
                className="inline-flex min-h-10 min-w-10 shrink-0 items-center justify-center rounded-lg hover:bg-rose-100"
              >
                <X className="h-4 w-4" />
              </button>
            </motion.div>
          )}
          {partialLoadIssues.length > 0 && (
            <motion.div
              role="alert"
              initial={{ opacity: 0, y: -8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-200 bg-amber-50 px-5 py-3 text-xs sm:text-sm text-amber-950 shadow-xs"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <AlertTriangle className="h-4 w-4 shrink-0 text-amber-700" />
                <span className="break-words">
                  {isEn
                    ? `Some accounting feeds could not sync (${partialLoadIssues.join(', ')}). Affected panels may show incomplete or prior data until reloaded.`
                    : `Một số nguồn dữ liệu kế toán chưa đồng bộ được (${partialLoadIssues.join(', ')}). Dữ liệu tại các mục này có thể chưa cập nhật cho tới khi tải lại.`}
                </span>
              </div>
              <button
                type="button"
                onClick={() => void loadAllRevenueData(true)}
                className="inline-flex min-h-10 items-center gap-1.5 rounded-full border border-amber-300 bg-white px-3.5 py-1.5 text-xs font-bold text-amber-900 hover:bg-amber-100/60"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                {isEn ? 'Retry' : 'Thử lại'}
              </button>
            </motion.div>
          )}
          {successBanner && (
            <motion.div
              role="status"
              initial={{ opacity: 0, y: -8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              className="flex items-center justify-between gap-3 rounded-2xl border border-[#16422C]/30 bg-[#E7F7D4]/70 px-5 py-3 text-xs sm:text-sm font-semibold text-[#16422C] shadow-xs"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <CheckCircle2 className="h-4 w-4 shrink-0 text-[#16422C]" />
                <span className="break-words">{successBanner}</span>
              </div>
              <button
                type="button"
                aria-label={t('opsExtra.accountant.portal.common.close')}
                onClick={() => setSuccessBanner(null)}
                className="inline-flex min-h-10 min-w-10 shrink-0 items-center justify-center rounded-lg hover:bg-emerald-200/50"
              >
                <X className="h-4 w-4" />
              </button>
            </motion.div>
          )}
        </AnimatePresence>

        {/* ===================================================================== */}
        {/* 2. CLASSIC 12-COL SPLIT: 3-COL STICKY SIDEBAR + 9-COL MAIN WORKSPACE  */}
        {/* ===================================================================== */}
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 items-start">
          {/* LEFT 3 COLS: STICKY SIDEBAR NAVIGATION + REVENUE SUMMARY POD */}
          <aside className="lg:col-span-3 lg:sticky lg:top-24 space-y-4">
            <nav
              aria-label={t('opsExtra.accountant.portal.sidebar.navAria')}
              className="rounded-[26px] border border-neutral-200/90 bg-white p-3.5 shadow-xs space-y-1.5"
            >
              {WORKSPACE_TABS.map((tab) => {
                const isActive = activeTab === tab.id;
                const unpaidPartners =
                  revenueReport?.partnerSettlements.filter((p) => p.remainingPayable > 0).length ?? 0;
                const badgeLabel =
                  tab.id === 'OPERATIONS'
                    ? t('opsExtra.accountant.portal.sidebar.badges.orders', { count: revenueReport?.totalActiveOrders ?? 0 })
                    : tab.id === 'PARTNER_SETTLEMENT'
                      ? unpaidPartners > 0
                        ? t('opsExtra.accountant.portal.sidebar.badges.pendingPayout', { count: unpaidPartners })
                        : t('opsExtra.accountant.portal.sidebar.badges.partners', { count: tenants.length })
                      : tab.id === 'ORDER_REVENUE_SHEET'
                        ? (revenueReport?.vatInvoiceRequiredCount ?? 0) > 0
                          ? `${revenueReport?.vatInvoiceRequiredCount} VAT`
                          : undefined
                        : tab.id === 'COMMISSION_RULES'
                          ? t('opsExtra.accountant.portal.sidebar.badges.rules', { count: commissionRules.length })
                          : tab.id === 'FINANCE_LEDGER'
                            ? ledgerBalanceState === true
                              ? t('opsExtra.accountant.portal.sidebar.badges.balanced')
                              : ledgerBalanceState === false
                                ? t('opsExtra.accountant.portal.sidebar.badges.unbalanced')
                                : undefined
                            : payOsQueue.length > 0
                              ? t('opsExtra.accountant.portal.sidebar.badges.pendingQueue', { count: payOsQueue.length })
                              : undefined;

                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => selectTab(tab.id)}
                    className={`w-full rounded-[18px] px-4 py-3 text-left transition-all cursor-pointer ${
                      isActive
                        ? 'bg-[#16422C] text-white shadow-sm'
                        : 'text-[#0F172A] hover:bg-[#F4F8F4]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[13px] font-bold leading-snug">{t(tab.labelKey)}</span>
                      {badgeLabel && (
                        <span
                          className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold tabular-nums ${
                            isActive
                              ? 'bg-[#E7F7D4] text-[#16422C]'
                              : 'bg-[#F1F5F9] text-neutral-600'
                          }`}
                        >
                          {badgeLabel}
                        </span>
                      )}
                    </div>
                    <p
                      className={`mt-0.5 text-[11px] leading-snug line-clamp-1 ${
                        isActive ? 'text-emerald-100/85' : 'text-neutral-500'
                      }`}
                    >
                      {t(tab.shortDescKey)}
                    </p>
                  </button>
                );
              })}
            </nav>

            {/* Quick Accounting & Double-Entry Ledger Pod (matching Lessor & Admin sidebar pod) */}
            <div className="rounded-[24px] border border-neutral-200/90 bg-white p-5 shadow-xs space-y-3 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold text-[#0F172A]">{t('opsExtra.accountant.portal.sidebar.summaryTitle')}</span>
                <span
                  className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                    ledgerBalanceState === true
                      ? 'bg-[#E7F7D4] text-[#16422C]'
                      : ledgerBalanceState === false
                        ? 'bg-amber-100 text-amber-800'
                        : 'bg-slate-100 text-slate-600'
                  }`}
                >
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${
                      ledgerBalanceState === true
                        ? 'bg-emerald-600'
                        : ledgerBalanceState === false
                          ? 'bg-amber-600'
                          : 'bg-slate-400'
                    }`}
                  />
                  {ledgerBalanceState === true
                    ? t('opsExtra.accountant.portal.sidebar.debitEqCredit')
                    : ledgerBalanceState === false
                      ? t('opsExtra.accountant.portal.sidebar.reviewRequired')
                      : isEn
                        ? 'Pending sync'
                        : 'Chưa đồng bộ'}
                </span>
              </div>

              <div className="space-y-2 border-t border-slate-100 pt-2.5 text-[11.5px]">
                <div className="flex items-center justify-between">
                  <span className="text-neutral-500">{t('opsExtra.accountant.portal.sidebar.periodGmv')}</span>
                  <strong className="text-[#0F172A] tabular-nums">
                    {revenueReport ? formatVnd(revenueReport.grossMerchandiseValue) : '—'}
                  </strong>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-neutral-500">{t('opsExtra.accountant.portal.sidebar.grossPlatformRev')}</span>
                  <strong className="text-[#16422C] tabular-nums">
                    {revenueReport ? formatVnd(revenueReport.grossSystemRevenue) : '—'}
                  </strong>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-neutral-500">
                    {isTaxUnconfigured
                      ? t('opsExtra.accountant.portal.sidebar.taxLegacyLabel')
                      : t('opsExtra.accountant.portal.sidebar.vat10Label')}
                  </span>
                  <strong className="text-amber-700 tabular-nums">
                    {!revenueReport
                      ? '—'
                      : isTaxUnconfigured
                        ? t('opsExtra.accountant.portal.tax.unconfigured')
                        : headlineVat > 0
                          ? `-${formatVnd(headlineVat)}`
                          : headlineVat < 0
                            ? `+${formatVnd(Math.abs(headlineVat))}`
                            : formatVnd(0)}
                  </strong>
                </div>
                <div className="flex items-center justify-between border-t border-slate-100 pt-2">
                  <span className="font-bold text-[#0F172A]">
                    {isTaxUnconfigured
                      ? t('opsExtra.accountant.portal.sidebar.preTaxCommission')
                      : t('opsExtra.accountant.portal.sidebar.netRevenue')}
                  </span>
                  <strong className="text-[#16422C] tabular-nums">
                    {!revenueReport
                      ? '—'
                      : formatVnd(isTaxUnconfigured ? headlineRevenue : headlineNetAfterVat)}
                  </strong>
                </div>
              </div>

              <button
                type="button"
                onClick={() => {
                  setShowSimulator(true);
                  selectTab('ORDER_REVENUE_SHEET');
                }}
                className="w-full inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#0F172A] py-2.5 text-[11px] font-semibold text-white hover:bg-[#16422C] transition cursor-pointer"
              >
                <Calculator className="h-3.5 w-3.5" />
                {t('opsExtra.accountant.portal.sidebar.openSimulatorBtn')}
              </button>
            </div>
          </aside>

          {/* RIGHT 9 COLS: ACTIVE MODULE WORKSPACE */}
          <div className="min-w-0 lg:col-span-9">
            {loading && !revenueReport ? (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {[1, 2, 3, 4, 5, 6].map((idx) => (
              <div
                key={idx}
                className="h-36 animate-pulse rounded-3xl border border-neutral-200 bg-white p-6"
              >
                <div className="h-3.5 w-32 rounded bg-slate-200" />
                <div className="mt-4 h-7 w-44 rounded bg-slate-200" />
                <div className="mt-3 h-3 w-52 rounded bg-slate-100" />
              </div>
            ))}
          </div>
        ) : (
          <AnimatePresence mode="wait">
            {/* ========================================================================
                TAB 1: OPERATIONS — PLATFORM REVENUE P&L WORKSHEET
               ======================================================================== */}
            {activeTab === 'OPERATIONS' && revenueReport && (
              <motion.div
                key="tab-operations"
                initial={prefersReducedMotion ? false : { opacity: 0, y: 14 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -10 }}
                transition={{ duration: 0.35, ease: EXPO_EASE }}
                className="space-y-6"
              >
                {/* Revenue Formula Waterfall Card */}
                <div className="rounded-3xl border border-[#16422C]/15 bg-white p-5 sm:p-6 shadow-sm">
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between border-b border-slate-100 pb-4">
                    <div>
                      <span className="text-[11px] font-bold uppercase tracking-wider text-[#16422C]">
                        {t('opsExtra.accountant.portal.operations.waterfallEyebrow')}
                      </span>
                      <h2 className="mt-0.5 text-lg font-extrabold text-slate-900">
                        {t('opsExtra.accountant.portal.operations.waterfallTitle')}
                      </h2>
                    </div>

                    <div className="inline-flex rounded-full border border-slate-200 bg-slate-100 p-1 text-xs font-semibold">
                      <button
                        type="button"
                        onClick={() => setRecognitionViewMode('REALIZED_PLUS_ACCRUED')}
                        className={`rounded-full px-3 py-1 transition ${
                          recognitionViewMode === 'REALIZED_PLUS_ACCRUED'
                            ? 'bg-[#16422C] text-white shadow-sm'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        {t('opsExtra.accountant.portal.operations.viewCombined')}
                      </button>
                      <button
                        type="button"
                        onClick={() => setRecognitionViewMode('STRICT_VAS_REALIZED')}
                        className={`rounded-full px-3 py-1 transition ${
                          recognitionViewMode === 'STRICT_VAS_REALIZED'
                            ? 'bg-[#16422C] text-white shadow-sm'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        {t('opsExtra.accountant.portal.operations.viewRealizedOnly')}
                      </button>
                    </div>
                  </div>

                  <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-5">
                    <div className="rounded-2xl border border-slate-200/80 bg-slate-50/70 p-4">
                      <p className="text-[11px] font-bold uppercase text-slate-500">
                        {t('opsExtra.accountant.portal.operations.step1Title')}
                      </p>
                      <p className="mt-1.5 text-lg font-extrabold text-slate-900">
                        {formatVnd(revenueReport.grossMerchandiseValue)}
                      </p>
                      <p className="mt-1 text-[11.5px] text-slate-500">
                        {t('opsExtra.accountant.portal.operations.step1Sub', {
                          active: revenueReport.totalActiveOrders,
                          completed: revenueReport.completedOrders,
                          confirmed: revenueReport.confirmedOrders,
                        })}
                      </p>
                    </div>

                    <div className="rounded-2xl border border-sky-200/80 bg-sky-50/50 p-4">
                      <p className="text-[11px] font-bold uppercase text-sky-800">
                        {t('opsExtra.accountant.portal.operations.step2Title')}
                      </p>
                      <p className="mt-1.5 text-lg font-extrabold text-sky-950">
                        {formatVnd(revenueReport.onlineEscrowCollected)}
                      </p>
                      <p className="mt-1 text-[11.5px] text-sky-700">
                        {t('opsExtra.accountant.portal.operations.step2Sub', {
                          amount: formatVnd(revenueReport.counterRemainingCash),
                        })}
                      </p>
                    </div>

                    <div className="rounded-2xl border border-emerald-200 bg-emerald-50/60 p-4">
                      <p className="text-[11px] font-bold uppercase text-emerald-800">
                        {t('opsExtra.accountant.portal.operations.step3Title')}
                      </p>
                      <p className="mt-1.5 text-lg font-extrabold text-emerald-950">
                        {formatVnd(headlineRevenue)}
                      </p>
                      <p className="mt-1 text-[11.5px] text-emerald-700">
                        {t('opsExtra.accountant.portal.operations.step3Sub', {
                          realized: formatVnd(revenueReport.realizedPlatformRevenue),
                          accrued: formatVnd(revenueReport.accruedConfirmedCommission),
                        })}
                      </p>
                    </div>

                    <div className="rounded-2xl border border-amber-200 bg-amber-50/60 p-4">
                      <p className="text-[11px] font-bold uppercase text-amber-800">
                        {isTaxUnconfigured
                          ? t('opsExtra.accountant.portal.operations.step4TitleUnconfigured')
                          : t('opsExtra.accountant.portal.operations.step4TitleConfigured')}
                      </p>
                      <p className="mt-1.5 text-lg font-extrabold tabular-nums text-amber-950">
                        {isTaxUnconfigured
                          ? t('opsExtra.accountant.portal.tax.unconfigured')
                          : headlineVat > 0
                            ? `-${formatVnd(headlineVat)}`
                            : headlineVat < 0
                              ? `+${formatVnd(Math.abs(headlineVat))}`
                              : formatVnd(0)}
                      </p>
                      <p className="mt-1 text-[11.5px] text-amber-800">
                        {isTaxUnconfigured
                          ? t('opsExtra.accountant.portal.operations.step4SubUnconfigured', {
                              vat: formatVnd(headlineVat),
                              gatewayFee: formatVnd(revenueReport.estimatedGatewayFeeCost),
                            })
                          : t('opsExtra.accountant.portal.operations.step4SubConfigured', {
                              gatewayFee: formatVnd(revenueReport.estimatedGatewayFeeCost),
                            })}
                      </p>
                    </div>

                    <div className="rounded-2xl border-2 border-[#16422C] bg-[#16422C] p-4 text-white shadow-md">
                      <p className="text-[11px] font-bold uppercase text-emerald-200">
                        {isTaxUnconfigured
                          ? t('opsExtra.accountant.portal.operations.step5TitleUnconfigured')
                          : t('opsExtra.accountant.portal.operations.step5TitleConfigured')}
                      </p>
                      <p className="mt-1.5 text-xl font-extrabold tabular-nums text-white">
                        {formatVnd(isTaxUnconfigured ? headlineRevenue : headlineNetAfterVat)}
                      </p>
                      <p className="mt-1 text-[11.5px] tabular-nums text-emerald-100/90">
                        {isTaxUnconfigured
                          ? t('opsExtra.accountant.portal.operations.step5SubUnconfigured', {
                              amount: formatVnd(headlineRevenue - revenueReport.estimatedGatewayFeeCost),
                            })
                          : t('opsExtra.accountant.portal.operations.step5SubConfigured', {
                              amount: formatVnd(headlineNetAfterVat - revenueReport.estimatedGatewayFeeCost),
                            })}
                      </p>
                    </div>
                  </div>
                </div>

                {/* 6 KPI Stagger Cards */}
                <motion.div
                  variants={DASHBOARD_STAGGER_CONTAINER}
                  initial="hidden"
                  animate="show"
                  className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4"
                >
                  <motion.div
                    variants={DASHBOARD_STAGGER_ITEM}
                    className="rounded-3xl border border-neutral-200/90 bg-white p-5 shadow-sm hover:shadow-md transition"
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
                        {t('opsExtra.accountant.portal.operations.kpis.realizedTitle')}
                      </span>
                      <span className="rounded-xl bg-emerald-50 p-2 text-[#16422C]">
                        <TrendingUp className="h-4 w-4" />
                      </span>
                    </div>
                    <p className="mt-3 text-2xl font-extrabold text-[#16422C]">
                      <AnimatedVnd value={revenueReport.realizedPlatformRevenue} />
                    </p>
                    <div className="mt-2 flex items-center justify-between text-xs text-slate-500">
                      <span>
                        {t('opsExtra.accountant.portal.operations.kpis.completedCommission', {
                          amount: formatVnd(revenueReport.realizedCompletedCommission),
                        })}
                      </span>
                      <span className="font-semibold text-teal-700">
                        {t('opsExtra.accountant.portal.operations.kpis.forfeitCommission', {
                          amount: formatVnd(revenueReport.realizedForfeitCommission),
                        })}
                      </span>
                    </div>
                  </motion.div>

                  <motion.div
                    variants={DASHBOARD_STAGGER_ITEM}
                    className="rounded-3xl border border-neutral-200/90 bg-white p-5 shadow-sm hover:shadow-md transition"
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
                        {t('opsExtra.accountant.portal.operations.kpis.accruedTitle')}
                      </span>
                      <span className="rounded-xl bg-amber-50 p-2 text-amber-700">
                        <Clock3 className="h-4 w-4" />
                      </span>
                    </div>
                    <p className="mt-3 text-2xl font-extrabold text-amber-700">
                      <AnimatedVnd value={revenueReport.accruedConfirmedCommission} />
                    </p>
                    <div className="mt-2 flex items-center justify-between text-xs text-slate-500">
                      <span>
                        {t('opsExtra.accountant.portal.operations.kpis.accruedSub', {
                          count: revenueReport.confirmedOrders,
                        })}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setOrderRecognitionFilter('ACCRUED');
                          selectTab('ORDER_REVENUE_SHEET');
                        }}
                        className="font-bold text-[#16422C] hover:underline"
                      >
                        {t('opsExtra.accountant.portal.operations.kpis.viewOrders')}
                      </button>
                    </div>
                  </motion.div>

                  <motion.div
                    variants={DASHBOARD_STAGGER_ITEM}
                    className="rounded-3xl border border-neutral-200/90 bg-white p-5 shadow-sm hover:shadow-md transition"
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
                        {t('opsExtra.accountant.portal.operations.kpis.payableTitle')}
                      </span>
                      <span className="rounded-xl bg-sky-50 p-2 text-sky-700">
                        <Landmark className="h-4 w-4" />
                      </span>
                    </div>
                    <p className="mt-3 text-2xl font-extrabold text-slate-900">
                      <AnimatedVnd value={revenueReport.remainingPartnerPayable} />
                    </p>
                    <div className="mt-2 flex items-center justify-between text-xs text-slate-500">
                      <span>
                        {t('opsExtra.accountant.portal.operations.kpis.payableSub', {
                          amount: formatVnd(revenueReport.totalPartnerGrossPayable),
                        })}
                      </span>
                      <button
                        type="button"
                        onClick={() => selectTab('PARTNER_SETTLEMENT')}
                        className="font-bold text-[#16422C] hover:underline"
                      >
                        {t('opsExtra.accountant.portal.operations.kpis.disburseAction')}
                      </button>
                    </div>
                  </motion.div>

                  <motion.div
                    variants={DASHBOARD_STAGGER_ITEM}
                    className="rounded-3xl border border-neutral-200/90 bg-white p-5 shadow-sm hover:shadow-md transition"
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
                        {isTaxUnconfigured
                          ? t('opsExtra.accountant.portal.operations.kpis.vatTitleUnconfigured')
                          : t('opsExtra.accountant.portal.operations.kpis.vatTitleConfigured')}
                      </span>
                      <span className="rounded-xl bg-purple-50 p-2 text-purple-700">
                        <Receipt className="h-4 w-4" />
                      </span>
                    </div>
                    {isTaxUnconfigured ? (
                      <div className="mt-3 space-y-1">
                        <p className="text-lg font-extrabold text-amber-900">
                          {t('opsExtra.accountant.portal.tax.unconfiguredTitle')}
                        </p>
                        <p className="text-[11px] text-amber-800 leading-snug">
                          {taxTreatmentNote}
                        </p>
                        <p className="text-[10.5px] text-slate-400">
                          {t('opsExtra.accountant.portal.operations.kpis.vatLegacyNote', {
                            amount: formatVnd(revenueReport.estimatedVatPayable),
                          })}
                        </p>
                      </div>
                    ) : (
                      <p className="mt-3 text-2xl font-extrabold text-slate-900">
                        <AnimatedVnd value={revenueReport.estimatedVatPayable} />
                      </p>
                    )}
                    <div className="mt-2 flex items-center justify-between text-xs text-slate-500">
                      <span>
                        {t('opsExtra.accountant.portal.operations.kpis.vatIssuedCount', {
                          issued: revenueReport.vatInvoiceIssuedCount,
                          required: revenueReport.vatInvoiceRequiredCount,
                        })}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setOnlyVatOrders(true);
                          selectTab('ORDER_REVENUE_SHEET');
                        }}
                        className="font-bold text-[#16422C] hover:underline"
                      >
                        {isTaxUnconfigured
                          ? t('opsExtra.accountant.portal.operations.kpis.viewSheetAction')
                          : t('opsExtra.accountant.portal.operations.kpis.issueVatAction')}
                      </button>
                    </div>
                  </motion.div>

                  <motion.div
                    variants={DASHBOARD_STAGGER_ITEM}
                    className="rounded-3xl border border-neutral-200/90 bg-white p-5 shadow-sm hover:shadow-md transition"
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
                        {t('opsExtra.accountant.portal.operations.kpis.forfeitTitle')}
                      </span>
                      <span className="rounded-xl bg-rose-50 p-2 text-rose-700">
                        <RotateCcw className="h-4 w-4" />
                      </span>
                    </div>
                    <p className="mt-3 text-2xl font-extrabold text-slate-900">
                      <AnimatedVnd value={revenueReport.totalForfeitedDeposits} />
                    </p>
                    <div className="mt-2 flex items-center justify-between text-xs text-slate-500">
                      <span>
                        {t('opsExtra.accountant.portal.operations.kpis.refundedSub', {
                          amount: formatVnd(revenueReport.totalCustomerRefunded),
                        })}
                      </span>
                      <span>
                        {t('opsExtra.accountant.portal.operations.kpis.pendingRefundSub', {
                          amount: formatVnd(revenueReport.pendingCustomerRefunds),
                        })}
                      </span>
                    </div>
                  </motion.div>

                  <motion.div
                    variants={DASHBOARD_STAGGER_ITEM}
                    className="rounded-3xl border border-neutral-200/90 bg-white p-5 shadow-sm hover:shadow-md transition"
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
                        {t('opsExtra.accountant.portal.operations.kpis.takeRateTitle')}
                      </span>
                      <span className="rounded-xl bg-emerald-50 p-2 text-[#16422C]">
                        <Percent className="h-4 w-4" />
                      </span>
                    </div>
                    <p className="mt-3 text-2xl font-extrabold text-[#16422C] tabular-nums">
                      {revenueReport.effectiveTakeRatePct.toFixed(2)}%
                    </p>
                    <div className="mt-2 flex items-center justify-between text-xs text-slate-500">
                      <span>GMV: {formatVnd(revenueReport.grossMerchandiseValue)}</span>
                      <button
                        type="button"
                        onClick={() => selectTab('COMMISSION_RULES')}
                        className="font-bold text-[#16422C] hover:underline"
                      >
                        {t('opsExtra.accountant.portal.operations.kpis.configureRateAction')}
                      </button>
                    </div>
                  </motion.div>
                </motion.div>

                {/* Charts Row: Dual-Series Daily Revenue + System Revenue Composition Donut */}
                <ScrollReveal className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                  {/* Left 8 cols: Daily GMV Curve + Stacked Commission Bars */}
                  <div className="lg:col-span-8 rounded-3xl border border-neutral-200/90 bg-white p-6 shadow-sm">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h3 className="text-base font-extrabold text-slate-900">
                          {t('opsExtra.accountant.portal.charts.dailyTitle')}
                        </h3>
                        <p className="text-xs text-slate-500">
                          {t('opsExtra.accountant.portal.charts.dailySubtitle')}
                        </p>
                      </div>
                      <div className="flex items-center gap-3 text-[11px] font-semibold">
                        <span className="inline-flex items-center gap-1.5 text-slate-700">
                          <span className="h-2.5 w-2.5 rounded-full bg-[#0E4F7E]" /> {t('opsExtra.accountant.portal.charts.legendGmv')}
                        </span>
                        <span className="inline-flex items-center gap-1.5 text-slate-700">
                          <span className="h-2.5 w-2.5 rounded-sm bg-[#16422C]" /> {t('opsExtra.accountant.portal.charts.legendRealized')}
                        </span>
                        <span className="inline-flex items-center gap-1.5 text-slate-700">
                          <span className="h-2.5 w-2.5 rounded-sm bg-amber-500" /> {t('opsExtra.accountant.portal.charts.legendAccrued')}
                        </span>
                      </div>
                    </div>

                    {chartGeometry.items.length === 0 ? (
                      <div className="flex h-60 items-center justify-center text-sm text-slate-400">
                        {t('opsExtra.accountant.portal.charts.dailyEmpty')}
                      </div>
                    ) : (
                      <div className="relative mt-4">
                        <svg
                          viewBox={`0 0 ${chartGeometry.width} ${chartGeometry.height}`}
                          className="w-full h-[250px] overflow-visible"
                        >
                          <defs>
                            <linearGradient id="revGmvFill" x1="0" y1="0" x2="0" y2="1">
                              <stop offset="0%" stopColor="#0E4F7E" stopOpacity="0.16" />
                              <stop offset="100%" stopColor="#0E4F7E" stopOpacity="0.0" />
                            </linearGradient>
                          </defs>

                          {/* Horizontal Gridlines */}
                          {[0, 0.25, 0.5, 0.75, 1].map((ratio, idx) => {
                            const y = chartGeometry.padTop + chartGeometry.plotH * ratio;
                            const labelVal = Math.round(chartGeometry.maxGmv * (1 - ratio));
                            return (
                              <g key={idx}>
                                <line
                                  x1={chartGeometry.padLeft}
                                  y1={y}
                                  x2={chartGeometry.width - chartGeometry.padRight}
                                  y2={y}
                                  stroke="#E2E8F0"
                                  strokeDasharray="3 3"
                                />
                                <text
                                  x={chartGeometry.padLeft - 8}
                                  y={y + 4}
                                  textAnchor="end"
                                  className="fill-slate-400 text-[10px]"
                                >
                                  {labelVal >= 1_000_000
                                    ? t('opsExtra.accountant.portal.charts.millionsUnit', {
                                        val: (labelVal / 1_000_000).toFixed(1),
                                      })
                                    : t('opsExtra.accountant.portal.charts.thousandsUnit', {
                                        val: Math.round(labelVal / 1000),
                                      })}
                                </text>
                              </g>
                            );
                          })}

                          {/* GMV Area & Smooth Curve */}
                          {chartGeometry.gmvArea && (
                            <path d={chartGeometry.gmvArea} fill="url(#revGmvFill)" />
                          )}
                          {chartGeometry.gmvCurve && (
                            <motion.path
                              d={chartGeometry.gmvCurve}
                              fill="none"
                              stroke="#0E4F7E"
                              strokeWidth={2.6}
                              initial={prefersReducedMotion ? false : { pathLength: 0 }}
                              animate={{ pathLength: 1 }}
                              transition={{ duration: 0.9, ease: EXPO_EASE }}
                            />
                          )}

                          {/* Stacked Commission Bars + Hover Hitboxes */}
                          {chartGeometry.items.map((pt, idx) => {
                            const baseY = chartGeometry.padTop + chartGeometry.plotH;
                            const realY = baseY - pt.realizedH;
                            const accY = realY - pt.accruedH;
                            const isHovered = hoveredDayIdx === idx;
                            return (
                              <g
                                key={pt.date}
                                onMouseEnter={() => setHoveredDayIdx(idx)}
                                onMouseLeave={() => setHoveredDayIdx(null)}
                                className="cursor-pointer"
                              >
                                <rect
                                  x={pt.x - pt.barWidth / 2}
                                  y={realY}
                                  width={pt.barWidth}
                                  height={Math.max(0, pt.realizedH)}
                                  rx={3}
                                  fill={isHovered ? '#0F3320' : '#16422C'}
                                />
                                {pt.accruedH > 0 && (
                                  <rect
                                    x={pt.x - pt.barWidth / 2}
                                    y={accY}
                                    width={pt.barWidth}
                                    height={Math.max(0, pt.accruedH)}
                                    rx={3}
                                    fill="#F59E0B"
                                  />
                                )}
                                <circle
                                  cx={pt.x}
                                  cy={pt.gmvY}
                                  r={isHovered ? 5 : 3.2}
                                  fill="#FFFFFF"
                                  stroke="#0E4F7E"
                                  strokeWidth={2.2}
                                />
                                <text
                                  x={pt.x}
                                  y={baseY + 18}
                                  textAnchor="middle"
                                  className="fill-slate-500 text-[10px] font-medium"
                                >
                                  {formatShortDateLocale(pt.date, locale)}
                                </text>
                                <rect
                                  x={pt.x - 20}
                                  y={chartGeometry.padTop}
                                  width={40}
                                  height={chartGeometry.plotH}
                                  fill="transparent"
                                />
                              </g>
                            );
                          })}
                        </svg>

                        {/* Hover Tooltip */}
                        {hoveredDayIdx !== null && chartGeometry.items[hoveredDayIdx] && (
                          <div className="mt-2 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-xs">
                            <span className="font-bold text-slate-900">
                              {t('opsExtra.accountant.portal.charts.tooltipDay', {
                                date: chartGeometry.items[hoveredDayIdx].date,
                                count: chartGeometry.items[hoveredDayIdx].ordersCount,
                              })}
                            </span>
                            <span>
                              GMV: <strong>{formatVnd(chartGeometry.items[hoveredDayIdx].gmv)}</strong>
                            </span>
                            <span className="text-[#16422C]">
                              {t('opsExtra.accountant.portal.charts.tooltipRealized')}{' '}
                              <strong>{formatVnd(chartGeometry.items[hoveredDayIdx].realizedCommission)}</strong>
                            </span>
                            <span className="text-amber-700">
                              {t('opsExtra.accountant.portal.charts.tooltipAccrued')}{' '}
                              <strong>{formatVnd(chartGeometry.items[hoveredDayIdx].accruedCommission)}</strong>
                            </span>
                            <span className="text-sky-800">
                              {t('opsExtra.accountant.portal.charts.tooltipPartnerNet')}{' '}
                              <strong>{formatVnd(chartGeometry.items[hoveredDayIdx].partnerNet)}</strong>
                            </span>
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Right 4 cols: Donut Composition of System Revenue */}
                  <div className="lg:col-span-4 rounded-3xl border border-neutral-200/90 bg-white p-6 shadow-sm flex flex-col justify-between">
                    <div>
                      <div className="flex items-center justify-between">
                        <h3 className="text-base font-extrabold text-slate-900">
                          {t('opsExtra.accountant.portal.donut.title')}
                        </h3>
                        <PieChart className="h-4 w-4 text-[#16422C]" />
                      </div>
                      <p className="mt-0.5 text-xs text-slate-500">
                        {t('opsExtra.accountant.portal.donut.subtitle')}
                      </p>
                    </div>

                    <div className="my-5 flex items-center justify-center">
                      <div className="relative h-44 w-44">
                        <svg viewBox="0 0 160 160" className="h-full w-full -rotate-90">
                          <circle
                            cx="80"
                            cy="80"
                            r={revenueDonut.r}
                            fill="none"
                            stroke="#F1F5F9"
                            strokeWidth="18"
                          />
                          {revenueDonut.arcs.map((arc) => (
                            <motion.circle
                              key={arc.key}
                              cx="80"
                              cy="80"
                              r={revenueDonut.r}
                              fill="none"
                              stroke={arc.color}
                              strokeWidth="18"
                              strokeDasharray={arc.dashArray}
                              strokeDashoffset={arc.dashOffset}
                              initial={prefersReducedMotion ? false : { opacity: 0 }}
                              animate={{ opacity: 1 }}
                              transition={{ duration: 0.6 }}
                            />
                          ))}
                        </svg>
                        <div className="absolute inset-0 flex flex-col items-center justify-center text-center px-3">
                          <span className="text-[10px] font-bold uppercase text-slate-400">
                            {t('opsExtra.accountant.portal.donut.totalLabel')}
                          </span>
                          <span className="text-sm font-extrabold text-slate-900">
                            {formatVnd(revenueDonut.total)}
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="space-y-2.5">
                      {revenueDonut.arcs.map((arc) => (
                        <div
                          key={arc.key}
                          className="flex items-center justify-between rounded-xl bg-slate-50 px-3 py-2 text-xs"
                        >
                          <div className="flex items-center gap-2">
                            <span
                              className="h-2.5 w-2.5 rounded-full shrink-0"
                              style={{ backgroundColor: arc.color }}
                            />
                            <span className="font-medium text-slate-700">{arc.label}</span>
                          </div>
                          <div className="text-right">
                            <span className="font-bold text-slate-900">{formatVnd(arc.amount)}</span>
                            <span className="ml-1.5 text-[11px] text-slate-400">({arc.pct}%)</span>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                </ScrollReveal>

                {/* Bottom Breakdown Row: Sport Margin Table + Gateway Volume Split */}
                <ScrollReveal className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                  {/* Sport Margin Table */}
                  <div className="lg:col-span-7 rounded-3xl border border-neutral-200/90 bg-white p-6 shadow-sm">
                    <div className="flex items-center justify-between mb-4">
                      <div>
                        <h3 className="text-base font-extrabold text-slate-900">
                          {t('opsExtra.accountant.portal.sportTable.title')}
                        </h3>
                        <p className="text-xs text-slate-500">
                          {t('opsExtra.accountant.portal.sportTable.subtitle')}
                        </p>
                      </div>
                    </div>

                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs">
                        <thead>
                          <tr className="border-b border-slate-200 text-[11px] font-bold uppercase text-slate-500">
                            <th className="py-2.5 pr-3">{t('opsExtra.accountant.portal.sportTable.cols.sport')}</th>
                            <th className="py-2.5 px-2 text-right">{t('opsExtra.accountant.portal.sportTable.cols.orders')}</th>
                            <th className="py-2.5 px-2 text-right">{t('opsExtra.accountant.portal.sportTable.cols.grossGmv')}</th>
                            <th className="py-2.5 px-2 text-right">{t('opsExtra.accountant.portal.sportTable.cols.realized')}</th>
                            <th className="py-2.5 px-2 text-right">{t('opsExtra.accountant.portal.sportTable.cols.accrued')}</th>
                            <th className="py-2.5 pl-2 text-right">{t('opsExtra.accountant.portal.sportTable.cols.totalCommission')}</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {revenueReport.sportBreakdown.map((sp) => (
                            <tr key={sp.sportCode} className="hover:bg-slate-50/80">
                              <td className="py-3 pr-3 font-bold text-slate-900">{sp.sportName}</td>
                              <td className="py-3 px-2 text-right font-semibold text-slate-700">
                                {sp.ordersCount}
                              </td>
                              <td className="py-3 px-2 text-right font-semibold text-slate-800">
                                {formatVnd(sp.grossGmv)}
                              </td>
                              <td className="py-3 px-2 text-right font-semibold text-[#16422C]">
                                {formatVnd(sp.realizedCommission)}
                              </td>
                              <td className="py-3 px-2 text-right font-semibold text-amber-700">
                                {formatVnd(sp.accruedCommission)}
                              </td>
                              <td className="py-3 pl-2 text-right">
                                <span className="font-extrabold text-[#16422C]">
                                  {formatVnd(sp.totalCommission)}
                                </span>
                                <span className="ml-1.5 rounded-full bg-emerald-50 px-2 py-0.5 text-[10.5px] font-bold text-emerald-800">
                                  {sp.effectiveTakeRatePct}%
                                </span>
                              </td>
                            </tr>
                          ))}
                          {revenueReport.sportBreakdown.length === 0 && (
                            <tr>
                              <td colSpan={6} className="py-8 text-center text-slate-400">
                                {t('opsExtra.accountant.portal.sportTable.empty')}
                              </td>
                            </tr>
                          )}
                        </tbody>
                      </table>
                    </div>
                  </div>

                  {/* Payment Gateway Revenue & Clearing Split */}
                  <div className="lg:col-span-5 rounded-3xl border border-neutral-200/90 bg-white p-6 shadow-sm">
                    <div className="mb-4">
                      <h3 className="text-base font-extrabold text-slate-900">
                        {t('opsExtra.accountant.portal.gatewaySplit.title')}
                      </h3>
                      <p className="text-xs text-slate-500">
                        {t('opsExtra.accountant.portal.gatewaySplit.subtitle')}
                      </p>
                    </div>

                    <div className="space-y-3">
                      {revenueReport.gatewayBreakdown.map((gw) => (
                        <div
                          key={gw.provider}
                          className="rounded-2xl border border-slate-200/80 bg-slate-50/60 p-3.5"
                        >
                          <div className="flex items-center justify-between text-xs">
                            <span className="font-extrabold text-slate-900">
                              {t('opsExtra.accountant.portal.gatewaySplit.providerTxCount', {
                                provider: gw.provider,
                                count: gw.transactionsCount,
                              })}
                            </span>
                            <span className="font-bold text-[#16422C]">
                              {t('opsExtra.accountant.portal.gatewaySplit.netLabel', {
                                amount: formatVnd(gw.netClearedVolume),
                                pct: gw.sharePct,
                              })}
                            </span>
                          </div>
                          <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-slate-200">
                            <motion.div
                              initial={prefersReducedMotion ? false : { width: 0 }}
                              animate={{ width: `${Math.min(100, Math.max(4, gw.sharePct))}%` }}
                              transition={{ duration: 0.7, ease: EXPO_EASE }}
                              className="h-full rounded-full bg-[#16422C]"
                            />
                          </div>
                          <div className="mt-1.5 flex justify-between text-[11px] text-slate-500">
                            <span>
                              {t('opsExtra.accountant.portal.gatewaySplit.collectedLabel', {
                                amount: formatVnd(gw.collectedVolume),
                              })}
                            </span>
                            <span>
                              {t('opsExtra.accountant.portal.gatewaySplit.refundedLabel', {
                                amount: formatVnd(gw.refundedVolume),
                              })}
                            </span>
                          </div>
                        </div>
                      ))}
                      {revenueReport.gatewayBreakdown.length === 0 && (
                        <p className="py-8 text-center text-xs text-slate-400">
                          {t('opsExtra.accountant.portal.gatewaySplit.empty')}
                        </p>
                      )}
                    </div>
                  </div>
                </ScrollReveal>
              </motion.div>
            )}

            {/* ========================================================================
                TAB 2: PARTNER_SETTLEMENT — PARTNER SETTLEMENT & PAYOUTS
               ======================================================================== */}
            {activeTab === 'PARTNER_SETTLEMENT' && revenueReport && (
              <motion.div
                key="tab-partner-settlement"
                initial={prefersReducedMotion ? false : { opacity: 0, y: 14 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -10 }}
                transition={{ duration: 0.35, ease: EXPO_EASE }}
                className="space-y-6"
              >
                <div className="rounded-3xl border border-neutral-200/90 bg-white p-6 shadow-sm">
                  <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                    <div>
                      <span className="text-[11px] font-bold uppercase tracking-wider text-[#16422C]">
                        {t('opsExtra.accountant.portal.settlement.eyebrow')}
                      </span>
                      <h2 className="mt-0.5 text-xl font-extrabold text-slate-900">
                        {t('opsExtra.accountant.portal.settlement.title')}
                      </h2>
                      <p className="mt-1 text-xs text-slate-500">
                        {t('opsExtra.accountant.portal.settlement.formulaPrefix')}{' '}
                        <strong>{t('opsExtra.accountant.portal.settlement.formulaBalance')}</strong>{' '}
                        {t('opsExtra.accountant.portal.settlement.formulaBody')}
                      </p>
                    </div>
                    <ActionButton variant="outline" onClick={exportPartnerSettlementCsv}>
                      <FileSpreadsheet className="h-4 w-4" />
                      {t('opsExtra.accountant.portal.settlement.exportCsvBtn')}
                    </ActionButton>
                  </div>

                  {lastPayoutReceipt && (
                    <div className="mt-4 rounded-2xl border border-emerald-200 bg-emerald-50/70 p-4 text-xs text-emerald-950 flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <span className="font-extrabold uppercase text-emerald-800">
                          {t('opsExtra.accountant.portal.settlement.receiptCreatedLabel')}
                        </span>{' '}
                        {t('opsExtra.accountant.portal.settlement.receiptPartnerLabel')}{' '}
                        <strong>{lastPayoutReceipt.tenantName}</strong> •{' '}
                        {t('opsExtra.accountant.portal.settlement.receiptAmountLabel')}{' '}
                        <strong>{formatVnd(lastPayoutReceipt.disbursedAmount)}</strong> •{' '}
                        {t('opsExtra.accountant.portal.settlement.receiptBankRefLabel')}{' '}
                        <code className="rounded bg-white px-1.5 py-0.5 font-mono">
                          {lastPayoutReceipt.bankTransferRef}
                        </code>{' '}
                        • {t('opsExtra.accountant.portal.settlement.receiptJournalLabel')}{' '}
                        <code className="rounded bg-white px-1.5 py-0.5 font-mono">
                          {lastPayoutReceipt.journalId.slice(0, 8)}
                        </code>
                      </div>
                      <button
                        type="button"
                        onClick={() => selectTab('FINANCE_LEDGER')}
                        className="font-bold text-[#16422C] hover:underline"
                      >
                        {t('opsExtra.accountant.portal.settlement.verifyLedgerLink')}
                      </button>
                    </div>
                  )}

                  <LegacySettlementDisputePanel />
                  {(revenueReport.pendingPayoutRequests?.length ?? 0) > 0 && (
                    <div className="mt-4 rounded-2xl border border-amber-200 bg-amber-50/80 p-4 space-y-2.5">
                      <div className="text-xs font-extrabold uppercase tracking-wider text-amber-900">
                        {t('opsExtra.accountant.portal.settlement.pendingRequestsHeader', {
                          count: revenueReport.pendingPayoutRequests.length,
                        })}
                      </div>
                      <div className="space-y-2">
                        {revenueReport.pendingPayoutRequests.map((req) => {
                          const matchedPartner = revenueReport.partnerSettlements.find(
                            (p) => p.tenantId === req.tenantId
                          );
                          return (
                            <div
                              key={req.requestId}
                              className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200/80 bg-white px-3.5 py-2.5 text-xs"
                            >
                              <div>
                                <span className="font-mono font-bold text-amber-800">
                                  {req.requestCode}
                                </span>{' '}
                                • <strong className="text-slate-900">{req.tenantName}</strong> •{' '}
                                {t('opsExtra.accountant.portal.settlement.requestedWithdrawalLabel')}{' '}
                                <strong className="text-[#16422C]">{formatVnd(req.requestedAmount)}</strong>
                                {req.note && (
                                  <span className="text-slate-500"> — "{req.note}"</span>
                                )}
                              </div>
                              <div className="flex flex-wrap items-center gap-2">
                                {rejectingRequestId === req.requestId ? (
                                  <div className="flex flex-wrap items-center gap-2">
                                    <input
                                      type="text"
                                      value={rejectReasonInput}
                                      onChange={(e) => setRejectReasonInput(e.target.value)}
                                      aria-label={t('opsExtra.accountant.portal.settlement.rejectPrompt')}
                                      placeholder={t('opsExtra.accountant.portal.settlement.rejectPrompt')}
                                      disabled={rejectBusy}
                                      className="min-h-10 min-w-[180px] rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs"
                                    />
                                    <button
                                      type="button"
                                      disabled={rejectBusy || !rejectReasonInput.trim()}
                                      onClick={async () => {
                                        if (!rejectReasonInput.trim() || rejectBusy) return;
                                        setRejectBusy(true);
                                        setErrorBanner(null);
                                        try {
                                          await marketplaceApi.rejectPayout(req.requestId, rejectReasonInput.trim());
                                          setRejectingRequestId(null);
                                          setRejectReasonInput('');
                                          await loadAllRevenueData(true);
                                        } catch (error) {
                                          setErrorBanner(
                                            error instanceof Error
                                              ? error.message
                                              : t('opsExtra.accountant.portal.errors.rejectPayoutFailed')
                                          );
                                        } finally {
                                          setRejectBusy(false);
                                        }
                                      }}
                                      className="inline-flex min-h-10 items-center rounded-xl bg-rose-700 px-3 py-1.5 text-xs font-bold text-white hover:bg-rose-800 disabled:opacity-50"
                                    >
                                      {isEn ? 'Confirm return' : 'Xác nhận trả lại'}
                                    </button>
                                    <button
                                      type="button"
                                      disabled={rejectBusy}
                                      onClick={() => {
                                        setRejectingRequestId(null);
                                        setRejectReasonInput('');
                                      }}
                                      className="inline-flex min-h-10 items-center rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-600"
                                    >
                                      {t('opsExtra.accountant.portal.common.cancel')}
                                    </button>
                                  </div>
                                ) : (
                                  <button
                                    type="button"
                                    disabled={rejectBusy}
                                    className="inline-flex min-h-10 items-center rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                                    onClick={() => {
                                      setRejectingRequestId(req.requestId);
                                      setRejectReasonInput('');
                                    }}
                                  >
                                    {t('opsExtra.accountant.portal.settlement.returnRequestBtn')}
                                  </button>
                                )}
                                {matchedPartner && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      openPartnerPayoutModal(matchedPartner);
                                      setPayoutRequestId(req.requestId);
                                      setPayoutAmount(String(req.requestedAmount));
                                      setPayoutNote(
                                        t('opsExtra.accountant.portal.payout.requestNoteTemplate', {
                                          code: req.requestCode,
                                          noteSuffix: req.note ? `: ${req.note}` : '',
                                        })
                                      );
                                    }}
                                    className="inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-[#16422C] px-3.5 py-1.5 text-xs font-bold text-white hover:bg-[#1E563A] cursor-pointer"
                                  >
                                    <FileCheck2 className="h-3.5 w-3.5" />
                                    {isEn ? 'Record bank payout' : 'Ghi sổ khoản đã chi'}
                                  </button>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  <div className="mt-5 overflow-x-auto">
                    <table className="w-full min-w-[960px] text-left text-xs tabular-nums">
                      <thead>
                        <tr className="border-b border-slate-200 bg-slate-50/80 text-[11px] font-bold uppercase text-slate-600">
                          <th className="py-3 pl-3 pr-2">{t('opsExtra.accountant.portal.settlement.cols.partnerTax')}</th>
                          <th className="py-3 px-2">{t('opsExtra.accountant.portal.settlement.cols.beneficiaryBank')}</th>
                          <th className="py-3 px-2 text-center">{t('opsExtra.accountant.portal.settlement.cols.commissionFee')}</th>
                          <th className="py-3 px-2 text-center">{t('opsExtra.accountant.portal.settlement.cols.ordersSplit')}</th>
                          <th className="py-3 px-2 text-right">{t('opsExtra.accountant.portal.settlement.cols.grossGmv')}</th>
                          <th className="py-3 px-2 text-right">{t('opsExtra.accountant.portal.settlement.cols.onlineEscrow')}</th>
                          <th className="py-3 px-2 text-right text-[#16422C]">{t('opsExtra.accountant.portal.settlement.cols.platformCommission')}</th>
                          <th className="py-3 px-2 text-right">{t('opsExtra.accountant.portal.settlement.cols.partnerPayable')}</th>
                          <th className="py-3 px-2 text-right">{t('opsExtra.accountant.portal.settlement.cols.alreadyDisbursed')}</th>
                          <th className="py-3 px-2 text-right text-amber-800">{t('opsExtra.accountant.portal.settlement.cols.remainingPayable')}</th>
                          <th className="py-3 pl-2 pr-3 text-right">{t('opsExtra.accountant.portal.settlement.cols.action')}</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {revenueReport.partnerSettlements.map((p) => (
                          <tr key={p.tenantId} className="hover:bg-slate-50/80">
                            <td className="py-3.5 pl-3 pr-2">
                              <div className="font-extrabold text-slate-900">{p.tenantName}</div>
                              <div className="mt-0.5 flex items-center gap-2 text-[11px] text-slate-500">
                                <span>{t('opsExtra.accountant.portal.common.taxCodePrefix', { code: p.taxCode })}</span>
                                {onOpenPublicShop && (
                                  <button
                                    type="button"
                                    onClick={() => onOpenPublicShop(p.tenantId)}
                                    className="inline-flex items-center gap-0.5 text-[#16422C] font-semibold hover:underline"
                                  >
                                    {t('opsExtra.accountant.portal.settlement.shopLink')} <ExternalLink className="h-2.5 w-2.5" />
                                  </button>
                                )}
                              </div>
                            </td>
                            <td className="py-3.5 px-2">
                              <div className="font-semibold text-slate-800">
                                {p.bankCode} • {p.bankAccountNumber}
                              </div>
                              <div className="text-[11px] text-slate-500 truncate max-w-[160px]">
                                {p.bankAccountHolder}
                              </div>
                            </td>
                            <td className="py-3.5 px-2 text-center">
                              <span className="rounded-full bg-emerald-50 border border-emerald-200 px-2 py-0.5 font-bold text-[#16422C]">
                                {p.commissionRatePct}%
                              </span>
                              <div className="mt-0.5 text-[10px] text-slate-400">
                                {p.commissionBasis === 'LOCKED_PRICE'
                                  ? t('opsExtra.accountant.portal.commissionRules.basisLockedShort')
                                  : t('opsExtra.accountant.portal.commissionRules.basisDepositShort')}
                              </div>
                            </td>
                            <td className="py-3.5 px-2 text-center font-medium text-slate-700">
                              <span className="text-emerald-700 font-bold">{p.completedOrders}</span> /{' '}
                              <span className="text-amber-700">{p.confirmedOrders}</span> /{' '}
                              <span className="text-slate-400">{p.cancelledOrNoShowOrders}</span>
                            </td>
                            <td className="py-3.5 px-2 text-right font-semibold text-slate-800">
                              {formatVnd(p.grossGmv)}
                            </td>
                            <td className="py-3.5 px-2 text-right font-semibold text-sky-900">
                              {formatVnd(p.onlineEscrowCollected)}
                            </td>
                            <td className="py-3.5 px-2 text-right">
                              <div className="font-extrabold text-[#16422C]">
                                {p.realizedCommission > 0
                                  ? `-${formatVnd(p.realizedCommission)}`
                                  : p.realizedCommission < 0
                                    ? `+${formatVnd(Math.abs(p.realizedCommission))}`
                                    : formatVnd(0)}
                              </div>
                              {p.accruedCommission > 0 && (
                                <div className="text-[10px] text-amber-700">
                                  {t('opsExtra.accountant.portal.settlement.accruedInline', {
                                    amount: formatVnd(p.accruedCommission),
                                  })}
                                </div>
                              )}
                            </td>
                            <td className="py-3.5 px-2 text-right font-bold text-slate-900">
                              {formatVnd(p.grossPartnerPayable)}
                            </td>
                            <td className="py-3.5 px-2 text-right font-semibold text-slate-600">
                              {formatVnd(p.alreadyDisbursed)}
                              {p.lastDisbursedAt && (
                                <div className="text-[10px] text-slate-400">
                                  {formatDateTimeLocale(p.lastDisbursedAt, locale)}
                                </div>
                              )}
                            </td>
                            <td className="py-3.5 px-2 text-right">
                              <span
                                className={`font-extrabold tabular-nums ${
                                  p.remainingPayable > 0 ? 'text-amber-700' : 'text-emerald-700'
                                }`}
                              >
                                {formatVnd(p.remainingPayable)}
                              </span>
                            </td>
                            <td className="py-3.5 pl-2 pr-3 text-right">
                              <button
                                type="button"
                                onClick={() => openPartnerPayoutModal(p)}
                                disabled={p.remainingPayable <= 0}
                                className={`inline-flex min-h-10 items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold transition ${
                                  p.remainingPayable > 0
                                    ? 'bg-[#16422C] text-white hover:bg-[#1E563A] shadow-sm cursor-pointer'
                                    : 'bg-slate-100 text-slate-400 cursor-not-allowed'
                                }`}
                              >
                                <FileCheck2 className="h-3.5 w-3.5" />
                                {p.remainingPayable > 0
                                  ? isEn
                                    ? 'Record external transfer'
                                    : 'Ghi nhận đã chuyển khoản'
                                  : t('opsExtra.accountant.portal.settlement.settledBadge')}
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* Persisted Partner Settlement Payout Ledger (from partner_settlements DB table) */}
                <div className="rounded-3xl border border-neutral-200/90 bg-white p-6 shadow-sm">
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
                    <div>
                      <span className="text-[11px] font-bold uppercase tracking-wider text-[#16422C]">
                        {t('opsExtra.accountant.portal.settlement.historyEyebrow')}
                      </span>
                      <h3 className="mt-0.5 text-base font-extrabold text-slate-900">
                        {t('opsExtra.accountant.portal.settlement.historyTitle', {
                          count: revenueReport.settlementHistory?.length ?? 0,
                        })}
                      </h3>
                    </div>
                  </div>

                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead>
                        <tr className="border-b border-slate-200 bg-slate-50/80 text-[11px] font-bold uppercase text-slate-600">
                          <th className="py-2.5 pl-3 pr-2">{t('opsExtra.accountant.portal.settlement.historyCols.code')}</th>
                          <th className="py-2.5 px-2">{t('opsExtra.accountant.portal.settlement.historyCols.partner')}</th>
                          <th className="py-2.5 px-2">{t('opsExtra.accountant.portal.settlement.historyCols.bankAccount')}</th>
                          <th className="py-2.5 px-2">{t('opsExtra.accountant.portal.settlement.historyCols.bankRef')}</th>
                          <th className="py-2.5 px-2">{t('opsExtra.accountant.portal.settlement.historyCols.period')}</th>
                          <th className="py-2.5 px-2 text-right">{t('opsExtra.accountant.portal.settlement.historyCols.disbursed')}</th>
                          <th className="py-2.5 px-2 text-right">{t('opsExtra.accountant.portal.settlement.historyCols.remainingAfter')}</th>
                          <th className="py-2.5 pl-2 pr-3 text-right">{t('opsExtra.accountant.portal.settlement.historyCols.postedAt')}</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {(revenueReport.settlementHistory ?? []).map((s) => (
                          <tr key={s.settlementId} className="hover:bg-slate-50/80">
                            <td className="py-3 pl-3 pr-2 font-mono font-bold text-[#16422C]">
                              {s.settlementCode}
                            </td>
                            <td className="py-3 px-2 font-bold text-slate-900">{s.tenantName}</td>
                            <td className="py-3 px-2">
                              <span className="font-semibold text-slate-800">
                                {s.bankCode} • {s.bankAccountNumber}
                              </span>
                            </td>
                            <td className="py-3 px-2 font-mono font-semibold text-slate-700">
                              {s.bankTransferRef}
                            </td>
                            <td className="py-3 px-2 text-slate-600">{s.periodLabel}</td>
                            <td className="py-3 px-2 text-right font-extrabold text-[#16422C]">
                              {formatVnd(s.disbursedAmount)}
                            </td>
                            <td className="py-3 px-2 text-right font-semibold text-slate-600">
                              {formatVnd(s.remainingAfterSnapshot)}
                            </td>
                            <td className="py-3 pl-2 pr-3 text-right text-slate-500">
                              {formatDateTimeLocale(s.disbursedAt, locale)}
                            </td>
                          </tr>
                        ))}
                        {(revenueReport.settlementHistory?.length ?? 0) === 0 && (
                          <tr>
                            <td colSpan={8} className="py-8 text-center text-slate-400">
                              {t('opsExtra.accountant.portal.settlement.historyEmpty')}
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              </motion.div>
            )}

            {/* ========================================================================
                TAB 3: ORDER_REVENUE_SHEET — ORDER SHEET, VAT E-INVOICES & SIMULATOR
               ======================================================================== */}
            {activeTab === 'ORDER_REVENUE_SHEET' && revenueReport && (
              <motion.div
                key="tab-order-sheet"
                initial={prefersReducedMotion ? false : { opacity: 0, y: 14 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -10 }}
                transition={{ duration: 0.35, ease: EXPO_EASE }}
                className="space-y-6"
              >
                {/* Collapsible Interactive Revenue & Break-Even Simulator */}
                <div className="rounded-3xl border border-[#16422C]/20 bg-white p-5 sm:p-6 shadow-sm">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-[#16422C]/10 text-[#16422C]">
                        <Calculator className="h-5 w-5" />
                      </div>
                      <div>
                        <h3 className="text-base font-extrabold text-slate-900">
                          {t('opsExtra.accountant.portal.simulator.title')}
                        </h3>
                        <p className="text-xs text-slate-500">
                          {t('opsExtra.accountant.portal.simulator.subtitle')}
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setShowSimulator((v) => !v)}
                      className="inline-flex items-center gap-1.5 rounded-full border border-[#16422C]/25 bg-[#F4F8F4] px-4 py-2 text-xs font-bold text-[#16422C] hover:bg-emerald-100/60 transition"
                    >
                      {showSimulator
                        ? t('opsExtra.accountant.portal.simulator.collapseBtn')
                        : t('opsExtra.accountant.portal.simulator.expandBtn')}
                      <ChevronDown
                        className={`h-4 w-4 transition-transform ${showSimulator ? 'rotate-180' : ''}`}
                      />
                    </button>
                  </div>

                  <AnimatePresence>
                    {showSimulator && (
                      <motion.div
                        initial={{ opacity: 0, height: 0 }}
                        animate={{ opacity: 1, height: 'auto' }}
                        exit={{ opacity: 0, height: 0 }}
                        className="overflow-hidden"
                      >
                        <div className="mt-5 grid grid-cols-1 lg:grid-cols-12 gap-5 border-t border-slate-100 pt-5">
                          <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-2 gap-4">
                            <label className="block text-xs">
                              <span className="font-bold text-slate-700">
                                {t('opsExtra.accountant.portal.simulator.monthlyOrders', { count: simMonthlyOrders })}
                              </span>
                              <input
                                type="range"
                                min={50}
                                max={3000}
                                step={25}
                                value={simMonthlyOrders}
                                onChange={(e) => setSimMonthlyOrders(Number(e.target.value))}
                                className="mt-2 w-full accent-[#16422C]"
                              />
                            </label>

                            <label className="block text-xs">
                              <span className="font-bold text-slate-700">
                                {t('opsExtra.accountant.portal.simulator.avgPrice', { price: formatVnd(simAvgPrice) })}
                              </span>
                              <input
                                type="range"
                                min={100000}
                                max={1200000}
                                step={20000}
                                value={simAvgPrice}
                                onChange={(e) => setSimAvgPrice(Number(e.target.value))}
                                className="mt-2 w-full accent-[#16422C]"
                              />
                            </label>

                            <label className="block text-xs">
                              <span className="font-bold text-slate-700">
                                {t('opsExtra.accountant.portal.simulator.depositPct', { pct: simDepositPct })}
                              </span>
                              <input
                                type="range"
                                min={20}
                                max={100}
                                step={5}
                                value={simDepositPct}
                                onChange={(e) => setSimDepositPct(Number(e.target.value))}
                                className="mt-2 w-full accent-[#16422C]"
                              />
                            </label>

                            <label className="block text-xs">
                              <span className="font-bold text-slate-700">
                                {t('opsExtra.accountant.portal.simulator.commissionPct', { pct: simCommissionPct })}
                              </span>
                              <input
                                type="range"
                                min={3}
                                max={25}
                                step={0.5}
                                value={simCommissionPct}
                                onChange={(e) => setSimCommissionPct(Number(e.target.value))}
                                className="mt-2 w-full accent-[#16422C]"
                              />
                            </label>

                            <label className="block text-xs">
                              <span className="font-bold text-slate-700">
                                {t('opsExtra.accountant.portal.simulator.forfeitRatePct', { pct: simForfeitRatePct })}
                              </span>
                              <input
                                type="range"
                                min={0}
                                max={30}
                                step={1}
                                value={simForfeitRatePct}
                                onChange={(e) => setSimForfeitRatePct(Number(e.target.value))}
                                className="mt-2 w-full accent-[#16422C]"
                              />
                            </label>

                            <div className="text-xs">
                              <span className="font-bold text-slate-700 block mb-1.5">
                                {t('opsExtra.accountant.portal.simulator.basisLabel')}
                              </span>
                              <div className="inline-flex rounded-xl border border-slate-200 bg-slate-100 p-1">
                                <button
                                  type="button"
                                  onClick={() => setSimBasis('LOCKED_PRICE')}
                                  className={`rounded-lg px-2.5 py-1 font-bold transition ${
                                    simBasis === 'LOCKED_PRICE'
                                      ? 'bg-[#16422C] text-white'
                                      : 'text-slate-600'
                                  }`}
                                >
                                  {t('opsExtra.accountant.portal.simulator.basisLockedBtn')}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setSimBasis('COLLECTED_DEPOSIT')}
                                  className={`rounded-lg px-2.5 py-1 font-bold transition ${
                                    simBasis === 'COLLECTED_DEPOSIT'
                                      ? 'bg-[#16422C] text-white'
                                      : 'text-slate-600'
                                  }`}
                                >
                                  {t('opsExtra.accountant.portal.simulator.basisDepositBtn', { pct: simDepositPct })}
                                </button>
                              </div>
                            </div>
                          </div>

                          <div className="lg:col-span-5 rounded-2xl border border-[#16422C]/20 bg-[#F4F8F4] p-4 space-y-2.5 text-xs">
                            <div className="flex justify-between">
                              <span className="text-slate-600">{t('opsExtra.accountant.portal.simulator.projectedGmv')}</span>
                              <strong className="text-slate-900">{formatVnd(simResult.totalGmv)}</strong>
                            </div>
                            <div className="flex justify-between">
                              <span className="text-slate-600">{t('opsExtra.accountant.portal.simulator.onlineEscrow')}</span>
                              <strong className="text-sky-900">{formatVnd(simResult.onlineCollected)}</strong>
                            </div>
                            <div className="flex justify-between">
                              <span className="text-slate-600">
                                {t('opsExtra.accountant.portal.simulator.grossCommission', { rate: simResult.effectiveTakeRate })}
                              </span>
                              <strong className="text-[#16422C] text-sm">
                                {formatVnd(simResult.grossPlatformRev)}
                              </strong>
                            </div>
                            <div className="flex justify-between text-amber-800">
                              <span>{t('opsExtra.accountant.portal.simulator.legacyVat')}</span>
                              <strong>-{formatVnd(simResult.vat10)}</strong>
                            </div>
                            <div className="flex justify-between text-slate-500">
                              <span>{t('opsExtra.accountant.portal.simulator.gatewayCost')}</span>
                              <strong>-{formatVnd(simResult.gatewayCost)}</strong>
                            </div>
                            <div className="border-t border-[#16422C]/20 pt-2 flex justify-between text-sm">
                              <span className="font-extrabold text-[#16422C]">
                                {t('opsExtra.accountant.portal.simulator.netProfit')}
                              </span>
                              <span className="font-extrabold text-[#16422C]">
                                {formatVnd(simResult.netOperatingProfit)}
                              </span>
                            </div>
                            <div className="flex justify-between text-[11px] text-slate-500 pt-1">
                              <span>{t('opsExtra.accountant.portal.simulator.partnerNetIncome')}</span>
                              <strong>{formatVnd(simResult.partnerTotalIncome)}</strong>
                            </div>
                          </div>
                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>

                {/* Order-by-Order Revenue Worksheet & VAT Queue */}
                <div className="rounded-3xl border border-neutral-200/90 bg-white p-6 shadow-sm">
                  <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
                    <div>
                      <span className="text-[11px] font-bold uppercase tracking-wider text-[#16422C]">
                        {t('opsExtra.accountant.portal.orderSheet.eyebrow')}
                      </span>
                      <h2 className="mt-0.5 text-xl font-extrabold text-slate-900">
                        {t('opsExtra.accountant.portal.orderSheet.title')}
                      </h2>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setOnlyVatOrders((v) => !v)}
                        className={`inline-flex items-center gap-1.5 rounded-full border px-3.5 py-2 text-xs font-bold transition ${
                          onlyVatOrders
                            ? 'border-purple-600 bg-purple-600 text-white'
                            : 'border-purple-200 bg-purple-50 text-purple-800 hover:bg-purple-100'
                        }`}
                      >
                        <Receipt className="h-3.5 w-3.5" />
                        {t('opsExtra.accountant.portal.orderSheet.vatFilterBtn', {
                          count: revenueReport.vatInvoiceRequiredCount,
                        })}
                      </button>

                      <ActionButton variant="outline" onClick={exportOrderSheetCsv}>
                        <Download className="h-4 w-4" />
                        {t('opsExtra.accountant.portal.orderSheet.exportCsvBtn')}
                      </ActionButton>
                    </div>
                  </div>

                  {/* Search & Recognition Status Filter */}
                  <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <div className="relative flex-1 max-w-md">
                      <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                      <input
                        type="text"
                        value={orderSearch}
                        onChange={(e) => setOrderSearch(e.target.value)}
                        placeholder={t('opsExtra.accountant.portal.orderSheet.searchPlaceholder')}
                        className="w-full rounded-full border border-slate-200 bg-slate-50 py-2 pl-9 pr-4 text-xs focus:border-[#16422C] focus:bg-white focus:outline-none"
                      />
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 text-xs">
                      {(
                        [
                          { id: 'ALL', labelKey: 'opsExtra.accountant.portal.orderSheet.filters.all' },
                          { id: 'REALIZED', labelKey: 'opsExtra.accountant.portal.orderSheet.filters.realized' },
                          { id: 'FORFEIT_REALIZED', labelKey: 'opsExtra.accountant.portal.orderSheet.filters.forfeitRealized' },
                          { id: 'ACCRUED', labelKey: 'opsExtra.accountant.portal.orderSheet.filters.accrued' },
                          { id: 'REFUNDED_ZERO', labelKey: 'opsExtra.accountant.portal.orderSheet.filters.refundedZero' },
                          { id: 'REFUND_PENDING', labelKey: 'opsExtra.accountant.portal.orderSheet.filters.refundPending' },
                          { id: 'CANCELLED_ZERO', labelKey: 'opsExtra.accountant.portal.orderSheet.filters.cancelledZero' },
                        ] as const
                      ).map((st) => (
                        <button
                          key={st.id}
                          type="button"
                          onClick={() => setOrderRecognitionFilter(st.id)}
                          className={`rounded-full px-3 py-1.5 font-semibold transition ${
                            orderRecognitionFilter === st.id
                              ? 'bg-[#16422C] text-white'
                              : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                          }`}
                        >
                          {t(st.labelKey)}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="mt-4 overflow-x-auto">
                    <table className="w-full min-w-[980px] text-left text-xs tabular-nums">
                      <thead>
                        <tr className="border-b border-slate-200 bg-slate-50/80 text-[11px] font-bold uppercase text-slate-600">
                          <th className="py-3 pl-3 pr-2">{t('opsExtra.accountant.portal.orderSheet.cols.orderSlot')}</th>
                          <th className="py-3 px-2">{t('opsExtra.accountant.portal.orderSheet.cols.partnerVenue')}</th>
                          <th className="py-3 px-2">{t('opsExtra.accountant.portal.orderSheet.cols.customer')}</th>
                          <th className="py-3 px-2 text-center">{t('opsExtra.accountant.portal.orderSheet.cols.recognition')}</th>
                          <th className="py-3 px-2 text-right">{t('opsExtra.accountant.portal.orderSheet.cols.gmv')}</th>
                          <th className="py-3 px-2 text-right">{t('opsExtra.accountant.portal.orderSheet.cols.onlinePaid')}</th>
                          <th className="py-3 px-2 text-center">{t('opsExtra.accountant.portal.orderSheet.cols.ratePct')}</th>
                          <th className="py-3 px-2 text-right text-[#16422C]">{t('opsExtra.accountant.portal.orderSheet.cols.platformRev')}</th>
                          <th className="py-3 px-2 text-right">{t('opsExtra.accountant.portal.orderSheet.cols.netAfterVat')}</th>
                          <th className="py-3 px-2 text-right">{t('opsExtra.accountant.portal.orderSheet.cols.partnerShare')}</th>
                          <th className="py-3 pl-2 pr-3 text-right">{t('opsExtra.accountant.portal.orderSheet.cols.vatInvoice')}</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {visibleOrderRows.map((o) => {
                          const badgeConf = RECOGNITION_BADGE_CONFIG[o.revenueRecognitionState];
                          const badge = badgeConf
                            ? { label: t(badgeConf.labelKey), className: badgeConf.className }
                            : {
                                label: o.revenueRecognitionState,
                                className: 'border-slate-200 bg-slate-50 text-slate-700',
                              };
                          return (
                            <tr key={o.reservationId} className="hover:bg-slate-50/80">
                              <td className="py-3 pl-3 pr-2">
                                <div className="font-mono font-bold text-slate-900">{o.orderCode}</div>
                                <div className="text-[11px] text-slate-500">
                                  {formatDateTimeLocale(o.slotStart, locale)} • {o.unitNumber}
                                </div>
                              </td>
                              <td className="py-3 px-2">
                                <div className="font-bold text-slate-800 truncate max-w-[180px]">
                                  {o.tenantName}
                                </div>
                                <div className="text-[11px] text-slate-500 truncate max-w-[180px]">
                                  {o.groupName} ({o.sportName})
                                </div>
                              </td>
                              <td className="py-3 px-2">
                                <div className="font-semibold text-slate-800">{o.customerName}</div>
                                <div className="text-[11px] text-slate-400">{o.paymentProvider}</div>
                              </td>
                              <td className="py-3 px-2 text-center">
                                <span
                                  className={`inline-block rounded-full border px-2.5 py-0.5 text-[10.5px] font-bold ${badge.className}`}
                                >
                                  {badge.label}
                                </span>
                              </td>
                              <td className="py-3 px-2 text-right font-semibold text-slate-900">
                                {formatVnd(o.grossOrderAmount)}
                              </td>
                              <td className="py-3 px-2 text-right font-medium text-sky-900">
                                {formatVnd(o.onlinePaid)}
                                {o.refundAmount > 0 && (
                                  <div className="text-[10px] text-rose-600">
                                    {t('opsExtra.accountant.portal.orderSheet.refundInline', {
                                      amount: formatVnd(o.refundAmount),
                                    })}
                                  </div>
                                )}
                              </td>
                              <td className="py-3 px-2 text-center font-bold text-slate-700">
                                {o.commissionRatePct}%
                              </td>
                              <td className="py-3 px-2 text-right font-extrabold text-[#16422C]">
                                {formatVnd(o.platformCommissionAmount)}
                              </td>
                              <td className="py-3 px-2 text-right font-semibold text-emerald-800">
                                {formatVnd(o.netPlatformRevenue)}
                                <div className="text-[10px] text-slate-400">
                                  VAT: {formatVnd(o.vatComponentAmount)}
                                </div>
                              </td>
                              <td className="py-3 px-2 text-right font-semibold text-slate-800">
                                {formatVnd(o.partnerNetAmount)}
                              </td>
                              <td className="py-3 pl-2 pr-3 text-right">
                                {o.vatInvoiceIssued ? (
                                  <div>
                                    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-[10.5px] font-bold text-emerald-800">
                                      <CheckCircle2 className="h-3 w-3" /> {o.vatInvoiceNumber}
                                    </span>
                                    {o.vatTaxCode && (
                                      <div className="text-[10px] text-slate-400 mt-0.5">
                                        {t('opsExtra.accountant.portal.common.taxCodePrefix', { code: o.vatTaxCode })}
                                      </div>
                                    )}
                                  </div>
                                ) : o.needVatInvoice ? (
                                  <div>
                                    <button
                                      type="button"
                                      disabled={isTaxUnconfigured}
                                      onClick={() => openIssueVatModal(o)}
                                      className="rounded-xl bg-purple-600 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-purple-700 disabled:cursor-not-allowed disabled:bg-neutral-300 disabled:text-neutral-600"
                                    >
                                      {isTaxUnconfigured
                                        ? t('opsExtra.accountant.portal.orderSheet.vatLockedBtn')
                                        : t('opsExtra.accountant.portal.orderSheet.issueVatBtn')}
                                    </button>
                                    <div className="text-[10px] text-purple-700 mt-0.5 truncate max-w-[130px]">
                                      {o.vatCompanyName || o.vatTaxCode || t('opsExtra.accountant.portal.orderSheet.customerRequestedVat')}
                                    </div>
                                  </div>
                                ) : o.bookingId ? (
                                  <button
                                    type="button"
                                    disabled={isTaxUnconfigured}
                                    onClick={() => openIssueVatModal(o)}
                                    className="rounded-lg border border-slate-200 px-2 py-1 text-[11px] font-semibold text-slate-600 hover:bg-slate-100 disabled:cursor-not-allowed disabled:bg-neutral-100 disabled:text-neutral-400"
                                  >
                                    {isTaxUnconfigured
                                      ? t('opsExtra.accountant.portal.tax.unconfigured')
                                      : t('opsExtra.accountant.portal.orderSheet.addVatBtn')}
                                  </button>
                                ) : (
                                  <span className="text-slate-300">—</span>
                                )}
                              </td>
                            </tr>
                          );
                        })}
                        {filteredOrderRows.length === 0 && (
                          <tr>
                            <td colSpan={11} className="py-10 text-center text-slate-400">
                              {t('opsExtra.accountant.portal.orderSheet.empty')}
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                  <div className="mt-4 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-600">
                    <span role="status">
                      {filteredOrderRows.length === 0
                        ? t('opsExtra.accountant.portal.orderSheet.zeroOrdersCount')
                        : t('opsExtra.accountant.portal.orderSheet.showingRange', {
                            from: (currentOrderSheetPage - 1) * orderSheetPageSize + 1,
                            to: Math.min(currentOrderSheetPage * orderSheetPageSize, filteredOrderRows.length),
                            total: filteredOrderRows.length,
                          })}
                      {' · '}
                      {t('opsExtra.accountant.portal.orderSheet.csvExportNote')}
                    </span>
                    <nav aria-label={t('opsExtra.accountant.portal.orderSheet.paginationAria')} className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={currentOrderSheetPage <= 1}
                        onClick={() => setOrderSheetPage(currentOrderSheetPage - 1)}
                        className="rounded-lg border border-slate-200 px-3 py-2 font-semibold hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
                      >
                        {t('opsExtra.accountant.portal.common.prevPage')}
                      </button>
                      <span>{currentOrderSheetPage} / {orderSheetPageCount}</span>
                      <button
                        type="button"
                        disabled={currentOrderSheetPage >= orderSheetPageCount}
                        onClick={() => setOrderSheetPage(currentOrderSheetPage + 1)}
                        className="rounded-lg border border-slate-200 px-3 py-2 font-semibold hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
                      >
                        {t('opsExtra.accountant.portal.common.nextPage')}
                      </button>
                    </nav>
                  </div>
                </div>

                {/* Persisted VAT E-Invoices Registry (from vat_invoices DB table) */}
                <div className="rounded-3xl border border-neutral-200/90 bg-white p-6 shadow-sm">
                  <div className="mb-4">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-purple-700">
                      {t('opsExtra.accountant.portal.vatRegistry.eyebrow')}
                    </span>
                    <h3 className="mt-0.5 text-base font-extrabold text-slate-900">
                      {t('opsExtra.accountant.portal.vatRegistry.title', {
                        count: revenueReport.vatInvoices?.length ?? 0,
                      })}
                    </h3>
                  </div>

                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead>
                        <tr className="border-b border-slate-200 bg-slate-50/80 text-[11px] font-bold uppercase text-slate-600">
                          <th className="py-2.5 pl-3 pr-2">{t('opsExtra.accountant.portal.vatRegistry.cols.invoiceNumber')}</th>
                          <th className="py-2.5 px-2">{t('opsExtra.accountant.portal.vatRegistry.cols.orderCode')}</th>
                          <th className="py-2.5 px-2">{t('opsExtra.accountant.portal.vatRegistry.cols.buyerTax')}</th>
                          <th className="py-2.5 px-2">{t('opsExtra.accountant.portal.vatRegistry.cols.provider')}</th>
                          <th className="py-2.5 px-2 text-right">{t('opsExtra.accountant.portal.vatRegistry.cols.orderValue')}</th>
                          <th className="py-2.5 px-2 text-right">{t('opsExtra.accountant.portal.vatRegistry.cols.taxableCommission')}</th>
                          <th className="py-2.5 px-2 text-right text-purple-800">{t('opsExtra.accountant.portal.vatRegistry.cols.vat10')}</th>
                          <th className="py-2.5 pl-2 pr-3 text-right">{t('opsExtra.accountant.portal.vatRegistry.cols.issuedAt')}</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {(revenueReport.vatInvoices ?? []).map((inv) => (
                          <tr key={inv.invoiceId} className="hover:bg-slate-50/80">
                            <td className="py-3 pl-3 pr-2 font-mono font-bold text-purple-800">
                              {inv.invoiceNumber}
                            </td>
                            <td className="py-3 px-2 font-mono font-semibold text-slate-800">
                              {inv.orderCode}
                            </td>
                            <td className="py-3 px-2">
                              <div className="font-bold text-slate-900">{inv.buyerCompanyName}</div>
                              <div className="text-[11px] text-slate-500">
                                {t('opsExtra.accountant.portal.common.taxCodePrefix', { code: inv.buyerTaxCode })}
                              </div>
                            </td>
                            <td className="py-3 px-2 font-medium text-slate-700">{inv.tenantName}</td>
                            <td className="py-3 px-2 text-right font-semibold text-slate-800">
                              {formatVnd(inv.grossOrderAmount)}
                            </td>
                            <td className="py-3 px-2 text-right font-semibold text-[#16422C]">
                              {formatVnd(inv.taxableCommissionAmount)}
                            </td>
                            <td className="py-3 px-2 text-right font-extrabold text-purple-800">
                              {formatVnd(inv.vatAmount)}
                            </td>
                            <td className="py-3 pl-2 pr-3 text-right text-slate-500">
                              {formatDateTimeLocale(inv.issuedAt, locale)}
                            </td>
                          </tr>
                        ))}
                        {(revenueReport.vatInvoices?.length ?? 0) === 0 && (
                          <tr>
                            <td colSpan={8} className="py-8 text-center text-slate-400">
                              {t('opsExtra.accountant.portal.vatRegistry.empty')}
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              </motion.div>
            )}

            {/* ========================================================================
                TAB 4: COMMISSION_RULES — COMMISSION FORMULAS & RATES (UC-19)
               ======================================================================== */}
            {activeTab === 'COMMISSION_RULES' && (
              <motion.div
                key="tab-commission-rules"
                initial={prefersReducedMotion ? false : { opacity: 0, y: 14 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -10 }}
                transition={{ duration: 0.35, ease: EXPO_EASE }}
                className="grid grid-cols-1 lg:grid-cols-12 gap-6"
              >
                {/* Left 5 cols: Create Commission Formula Form */}
                <form
                  onSubmit={handleCreateCommissionRule}
                  className="lg:col-span-5 rounded-3xl border border-neutral-200/90 bg-white p-6 shadow-sm space-y-4"
                >
                  <div>
                    <span className="text-[11px] font-bold uppercase tracking-wider text-[#16422C]">
                      {t('opsExtra.accountant.portal.commissionRules.formEyebrow')}
                    </span>
                    <h2 className="mt-0.5 text-lg font-extrabold text-slate-900">
                      {t('opsExtra.accountant.portal.commissionRules.formTitle')}
                    </h2>
                    <p className="mt-1 text-xs text-slate-500">
                      {t('opsExtra.accountant.portal.commissionRules.formDescPrefix')}{' '}
                      <code className="font-mono">EXCLUDE USING gist</code>{' '}
                      {t('opsExtra.accountant.portal.commissionRules.formDescSuffix')}
                    </p>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      {t('opsExtra.accountant.portal.commissionRules.partnerScopeLabel')}
                    </label>
                    <select
                      value={ruleTenantId}
                      onChange={(e) => setRuleTenantId(e.target.value)}
                      className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs font-semibold"
                    >
                      <option value="ALL">{t('opsExtra.accountant.portal.commissionRules.platformDefaultOption')}</option>
                      {tenants.map((tenant) => (
                        <option key={tenant.id} value={tenant.id}>
                          {t('opsExtra.accountant.portal.commissionRules.specificPartnerOption', {
                            name: tenant.name,
                          })}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      {t('opsExtra.accountant.portal.commissionRules.sportScopeLabel')}
                    </label>
                    <select
                      value={ruleSportId}
                      onChange={(e) => setRuleSportId(e.target.value)}
                      className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs font-semibold"
                    >
                      <option value="ALL">{t('opsExtra.accountant.portal.commissionRules.allSportsOption')}</option>
                      {sports.map((s) => (
                        <option key={s.id} value={String(s.id)}>
                          {s.name} ({s.code})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">
                        {t('opsExtra.accountant.portal.commissionRules.rateLabel')}
                      </label>
                      <input
                        type="number"
                        step="0.5"
                        min="0"
                        max="100"
                        value={ruleRatePercent}
                        onChange={(e) => setRuleRatePercent(e.target.value)}
                        className="w-full min-h-11 rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm font-extrabold tabular-nums text-[#16422C]"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">
                        {t('opsExtra.accountant.portal.commissionRules.basisLabel')}
                      </label>
                      <select
                        value={ruleBasis}
                        onChange={(e) =>
                          setRuleBasis(e.target.value as 'LOCKED_PRICE' | 'COLLECTED_DEPOSIT')
                        }
                        className="w-full min-h-11 rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-xs font-bold text-slate-800"
                      >
                        <option value="LOCKED_PRICE">
                          {t('opsExtra.accountant.portal.commissionRules.lockedPriceOption')}
                        </option>
                        <option value="COLLECTED_DEPOSIT">
                          {t('opsExtra.accountant.portal.commissionRules.collectedDepositOption')}
                        </option>
                      </select>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">
                        {t('opsExtra.accountant.portal.commissionRules.effectiveFromLabel')}
                      </label>
                      <input
                        type="date"
                        value={ruleEffectiveFrom}
                        onChange={(e) => setRuleEffectiveFrom(e.target.value)}
                        className="w-full min-h-11 rounded-xl border border-slate-200 px-3 py-2 text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">
                        {t('opsExtra.accountant.portal.commissionRules.effectiveToLabel')}
                      </label>
                      <input
                        type="date"
                        value={ruleEffectiveTo}
                        onChange={(e) => setRuleEffectiveTo(e.target.value)}
                        className="w-full min-h-11 rounded-xl border border-slate-200 px-3 py-2 text-xs"
                      />
                    </div>
                  </div>

                  <label className="flex items-center gap-2.5 rounded-2xl border border-slate-200 bg-slate-50 p-3 text-xs cursor-pointer">
                    <input
                      type="checkbox"
                      checked={ruleAppliesForfeit}
                      onChange={(e) => setRuleAppliesForfeit(e.target.checked)}
                      className="h-4 w-4 accent-[#16422C]"
                    />
                    <span className="font-medium text-slate-700">
                      {t('opsExtra.accountant.portal.commissionRules.appliesToForfeitPrefix')}{' '}
                      <strong>{t('opsExtra.accountant.portal.commissionRules.appliesToForfeitHighlight')}</strong>{' '}
                      {t('opsExtra.accountant.portal.commissionRules.appliesToForfeitSuffix')}
                    </span>
                  </label>

                  <ActionButton type="submit" disabled={ruleSubmitting} className="w-full justify-center">
                    <Plus className="h-4 w-4" />
                    {ruleSubmitting
                      ? t('opsExtra.accountant.portal.commissionRules.submittingBtn')
                      : t('opsExtra.accountant.portal.commissionRules.submitBtn')}
                  </ActionButton>
                </form>

                {/* Right 7 cols: Active & Historical Commission Rules */}
                <div className="lg:col-span-7 rounded-3xl border border-neutral-200/90 bg-white p-6 shadow-sm">
                  <h3 className="text-lg font-extrabold text-slate-900">
                    {t('opsExtra.accountant.portal.commissionRules.listTitle', {
                      count: commissionRules.length,
                    })}
                  </h3>
                  <p className="mt-0.5 text-xs text-slate-500">
                    {t('opsExtra.accountant.portal.commissionRules.priorityPrefix')}{' '}
                    <strong>{t('opsExtra.accountant.portal.commissionRules.priority1')}</strong> →{' '}
                    <strong>{t('opsExtra.accountant.portal.commissionRules.priority2')}</strong> →{' '}
                    <strong>{t('opsExtra.accountant.portal.commissionRules.priority3')}</strong> →{' '}
                    <strong>{t('opsExtra.accountant.portal.commissionRules.priority4')}</strong>.
                  </p>

                  <div className="mt-4 overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead>
                        <tr className="border-b border-slate-200 text-[11px] font-bold uppercase text-slate-500">
                          <th className="py-2.5 pr-2">{t('opsExtra.accountant.portal.commissionRules.cols.partnerScope')}</th>
                          <th className="py-2.5 px-2">{t('opsExtra.accountant.portal.commissionRules.cols.sport')}</th>
                          <th className="py-2.5 px-2 text-center">{t('opsExtra.accountant.portal.commissionRules.cols.rate')}</th>
                          <th className="py-2.5 px-2">{t('opsExtra.accountant.portal.commissionRules.cols.basis')}</th>
                          <th className="py-2.5 px-2 text-center">{t('opsExtra.accountant.portal.commissionRules.cols.forfeit')}</th>
                          <th className="py-2.5 pl-2 text-right">{t('opsExtra.accountant.portal.commissionRules.cols.status')}</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {commissionRules.map((rule) => (
                          <tr key={rule.id} className="hover:bg-slate-50">
                            <td className="py-3 pr-2 font-bold text-slate-900">{rule.tenantName}</td>
                            <td className="py-3 px-2 text-slate-700">{rule.sportName}</td>
                            <td className="py-3 px-2 text-center">
                              <span className="rounded-full bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 font-extrabold text-[#16422C]">
                                {rule.ratePercent}%
                              </span>
                            </td>
                            <td className="py-3 px-2 font-medium text-slate-700">
                              {rule.commissionBasis === 'LOCKED_PRICE'
                                ? t('opsExtra.accountant.portal.commissionRules.basisLockedPrice')
                                : t('opsExtra.accountant.portal.commissionRules.basisCollectedDeposit')}
                            </td>
                            <td className="py-3 px-2 text-center">
                              {rule.appliesToForfeit
                                ? t('opsExtra.accountant.portal.commissionRules.forfeitApplies')
                                : t('opsExtra.accountant.portal.commissionRules.forfeitExempt')}
                            </td>
                            <td className="py-3 pl-2 text-right">
                              <span
                                className={`rounded-full px-2 py-0.5 text-[10.5px] font-bold ${
                                  rule.status === 'ACTIVE'
                                    ? 'bg-emerald-100 text-emerald-800'
                                    : 'bg-slate-100 text-slate-500'
                                }`}
                              >
                                {rule.status}
                              </span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </motion.div>
            )}

            {/* ========================================================================
                TAB 5: FINANCE_LEDGER — IMMUTABLE DOUBLE-ENTRY LEDGER (UC-20)
               ======================================================================== */}
            {activeTab === 'FINANCE_LEDGER' && (
              <motion.div
                key="tab-finance-ledger"
                initial={prefersReducedMotion ? false : { opacity: 0, y: 14 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -10 }}
                transition={{ duration: 0.35, ease: EXPO_EASE }}
                className="space-y-6"
              >
                <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-neutral-200 bg-white p-2 shadow-xs">
                  <button
                    type="button"
                    onClick={() => setLedgerSubTab('COMMISSION_AUDIT')}
                    className={`rounded-xl px-4 py-2 text-xs font-bold transition ${
                      ledgerSubTab === 'COMMISSION_AUDIT'
                        ? 'bg-[#16422C] text-white'
                        : 'text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    {t('opsExtra.accountant.portal.ledger.subTabAudit')}
                  </button>
                  <button
                    type="button"
                    onClick={() => setLedgerSubTab('DOUBLE_ENTRY')}
                    className={`rounded-xl px-4 py-2 text-xs font-bold transition ${
                      ledgerSubTab === 'DOUBLE_ENTRY'
                        ? 'bg-[#16422C] text-white'
                        : 'text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    {t('opsExtra.accountant.portal.ledger.subTabDoubleEntry')}
                  </button>
                </div>

                {ledgerSubTab === 'COMMISSION_AUDIT' && (
                  <div className="rounded-3xl border border-neutral-200/90 bg-white p-6 shadow-sm space-y-5">
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                      <div>
                        <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#16422C]">
                          <Scale className="h-3.5 w-3.5" /> Source-Ledger Commission Audit (/api/v1/finance/commission-audit)
                        </span>
                        <h2 className="mt-0.5 text-xl font-extrabold text-slate-900">
                          {t('opsExtra.accountant.portal.ledger.auditTitle')}
                        </h2>
                        <p className="mt-1 text-xs text-slate-600">
                          {t('opsExtra.accountant.portal.ledger.auditDescPart1')}{' '}
                          (<code>commission net = credit - debit</code>)
                          {t('opsExtra.accountant.portal.ledger.auditDescPart2')}{' '}
                          <code>LEGACY_JOURNAL_ONLY</code>{' '}
                          {t('opsExtra.accountant.portal.ledger.auditDescPart3')}
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <ActionButton
                          variant="outline"
                          onClick={() => void loadCommissionAudit()}
                          disabled={auditLoading}
                        >
                          <RefreshCw className={`h-4 w-4 ${auditLoading ? 'animate-spin' : ''}`} />
                          {t('opsExtra.accountant.portal.ledger.reloadAuditBtn')}
                        </ActionButton>
                        <ActionButton
                          variant="outline"
                          disabled={!commissionAudit}
                          onClick={() => {
                            if (!commissionAudit) return;
                            const metaHeaders = [
                              t('opsExtra.accountant.portal.csv.audit.rowType'),
                              'Tenant Filter',
                              'From',
                              'To',
                              'Page',
                              'Size',
                              'HasMore',
                              'TotalEntries',
                              'JournalCount',
                              'CommissionCredits',
                              'CommissionDebits',
                              'NetCommissionRevenue',
                              'UnbalancedJournals',
                              'TaxTreatmentStatus',
                              'TaxTreatmentNote',
                              'LedgerEntryId',
                              'JournalId',
                              'ReservationId',
                              'BookingId',
                              'EntryTenantId',
                              'EventType',
                              'IdempotencyKey',
                              'RecognizedAt',
                              'ServiceAt',
                              'Direction',
                              'Amount',
                              'Currency',
                              'CommissionBasisAmount',
                              'CommissionRatePct',
                              'CommissionSnapshotStatus',
                              'TaxTreatmentCode',
                            ];
                            const metaRow = [
                              'SUMMARY_METADATA',
                              commissionAudit.tenantId ?? 'ALL',
                              commissionAudit.fromTime,
                              commissionAudit.toTime,
                              commissionAudit.page,
                              commissionAudit.size,
                              String(commissionAudit.hasMore),
                              commissionAudit.totalEntries,
                              commissionAudit.journalCount,
                              commissionAudit.commissionCredits,
                              commissionAudit.commissionDebits,
                              commissionAudit.netCommissionRevenue,
                              commissionAudit.unbalancedJournalCount,
                              commissionAudit.taxTreatmentStatus,
                              commissionAudit.taxTreatmentNote,
                              '', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '',
                            ];
                            const entryRows = commissionAudit.entries.map((entry) => [
                              'LEDGER_ENTRY',
                              commissionAudit.tenantId ?? 'ALL',
                              commissionAudit.fromTime,
                              commissionAudit.toTime,
                              commissionAudit.page,
                              commissionAudit.size,
                              String(commissionAudit.hasMore),
                              commissionAudit.totalEntries,
                              commissionAudit.journalCount,
                              commissionAudit.commissionCredits,
                              commissionAudit.commissionDebits,
                              commissionAudit.netCommissionRevenue,
                              commissionAudit.unbalancedJournalCount,
                              commissionAudit.taxTreatmentStatus,
                              commissionAudit.taxTreatmentNote,
                              entry.ledgerEntryId,
                              entry.journalId,
                              entry.reservationId ?? '',
                              entry.bookingId ?? '',
                              entry.tenantId,
                              entry.eventType,
                              entry.idempotencyKey,
                              entry.recognizedAt,
                              entry.serviceAt ?? '',
                              entry.direction,
                              entry.amount,
                              entry.currency,
                              entry.commissionBasisAmount ?? 'LEGACY_UNKNOWN',
                              entry.commissionRatePct ?? 'LEGACY_UNKNOWN',
                              entry.commissionSnapshotStatus,
                              entry.taxTreatmentCode,
                            ]);
                            downloadCsvUtf8(
                              `commission-audit-page-${commissionAudit.page + 1}-${new Date().toISOString().slice(0, 10)}.csv`,
                              metaHeaders,
                              [metaRow, ...entryRows]
                            );
                          }}
                        >
                          <Download className="h-4 w-4" />
                          {t('opsExtra.accountant.portal.ledger.exportAuditCsvBtn')}
                        </ActionButton>
                      </div>
                    </div>

                    {/* Tax status banner */}
                    <div className="rounded-2xl border border-amber-200 bg-amber-50/80 px-4 py-3 text-xs text-amber-950 space-y-1">
                      <div className="flex flex-wrap items-center justify-between gap-2 font-bold">
                        <span>
                          {t('opsExtra.accountant.portal.ledger.taxStatusLabel', { status: taxTreatmentStatus })}
                        </span>
                        <span>
                          {t('opsExtra.accountant.portal.ledger.scopeLabel', { scope: computedPeriodRange.label })}
                        </span>
                      </div>
                      <p>{taxTreatmentNote}</p>
                    </div>

                    {auditError && (
                      <div role="alert" className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-semibold text-rose-800">
                        {auditError}
                      </div>
                    )}

                    {commissionAudit && (
                      <>
                        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6 text-xs">
                          <div className="rounded-2xl border border-slate-200 bg-slate-50 p-3">
                            <div className="text-slate-500">Commission Credits</div>
                            <div className="mt-1 text-base font-extrabold tabular-nums text-[#16422C]">
                              {formatVnd(commissionAudit.commissionCredits)}
                            </div>
                          </div>
                          <div className="rounded-2xl border border-slate-200 bg-slate-50 p-3">
                            <div className="text-slate-500">Commission Debits</div>
                            <div className="mt-1 text-base font-extrabold tabular-nums text-rose-700">
                              {formatVnd(commissionAudit.commissionDebits)}
                            </div>
                          </div>
                          <div className="rounded-2xl border border-[#16422C]/25 bg-[#F4F8F4] p-3">
                            <div className="text-[#16422C] font-semibold">Net Commission (C-D)</div>
                            <div className="mt-1 text-base font-extrabold tabular-nums text-[#16422C]">
                              {formatVnd(commissionAudit.netCommissionRevenue)}
                            </div>
                          </div>
                          <div className="rounded-2xl border border-slate-200 bg-slate-50 p-3">
                            <div className="text-slate-500">{t('opsExtra.accountant.portal.ledger.kpis.entriesJournals')}</div>
                            <div className="mt-1 text-base font-extrabold tabular-nums text-slate-900">
                              {commissionAudit.totalEntries} / {commissionAudit.journalCount}
                            </div>
                          </div>
                          <div className="rounded-2xl border border-slate-200 bg-slate-50 p-3">
                            <div className="text-slate-500">{t('opsExtra.accountant.portal.ledger.kpis.unbalancedJournals')}</div>
                            <div className={`mt-1 text-base font-extrabold tabular-nums ${commissionAudit.unbalancedJournalCount > 0 ? 'text-rose-700' : 'text-emerald-700'}`}>
                              {commissionAudit.unbalancedJournalCount}
                            </div>
                          </div>
                          <div className="rounded-2xl border border-slate-200 bg-slate-50 p-3">
                            <div className="text-slate-500">{t('opsExtra.accountant.portal.ledger.kpis.pageSize')}</div>
                            <div className="mt-1 text-base font-extrabold tabular-nums text-slate-900">
                              #{commissionAudit.page + 1} ({commissionAudit.size})
                            </div>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
                          <div className="flex items-center gap-2 text-slate-600">
                            <span>{t('opsExtra.accountant.portal.ledger.pageSizeLabel')}</span>
                            <select
                              aria-label={t('opsExtra.accountant.portal.ledger.pageSizeAria')}
                              value={auditPageSize}
                              onChange={(e) => {
                                setAuditPageSize(Number(e.target.value));
                                setAuditPage(0);
                              }}
                              className="rounded-full border border-slate-200 bg-white px-3 py-1 font-semibold"
                            >
                              {[25, 50, 100, 200].map((s) => (
                                <option key={s} value={s}>
                                  {t('opsExtra.accountant.portal.ledger.rowsPerPage', { count: s })}
                                </option>
                              ))}
                            </select>
                            <span>
                              {t('opsExtra.accountant.portal.ledger.dateRangeLabel', {
                                from: commissionAudit.fromTime.slice(0, 10),
                                to: commissionAudit.toTime.slice(0, 10),
                              })}
                            </span>
                          </div>

                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              disabled={auditLoading || auditPage <= 0}
                              onClick={() => setAuditPage((p) => Math.max(0, p - 1))}
                              className="rounded-full border border-slate-200 bg-white px-3.5 py-1.5 font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40"
                            >
                              ← {t('opsExtra.accountant.portal.common.prevPage')}
                            </button>
                            <span className="font-bold tabular-nums text-slate-700">
                              {t('opsExtra.accountant.portal.ledger.pageIndicator', {
                                page: commissionAudit.page + 1,
                                status: commissionAudit.hasMore
                                  ? t('opsExtra.accountant.portal.ledger.hasMoreSuffix')
                                  : t('opsExtra.accountant.portal.ledger.lastPageSuffix'),
                              })}
                            </span>
                            <button
                              type="button"
                              disabled={auditLoading || !commissionAudit.hasMore}
                              onClick={() => setAuditPage((p) => p + 1)}
                              className="rounded-full border border-slate-200 bg-white px-3.5 py-1.5 font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40"
                            >
                              {t('opsExtra.accountant.portal.common.nextPage')} →
                            </button>
                          </div>
                        </div>

                        <div className="overflow-x-auto">
                          <table className="w-full text-left text-xs">
                            <thead>
                              <tr className="border-b border-slate-200 bg-slate-50/80 text-[11px] font-bold uppercase text-slate-600">
                                <th className="py-3 pl-3 pr-2">{t('opsExtra.accountant.portal.ledger.auditCols.recognizedService')}</th>
                                <th className="py-3 px-2">{t('opsExtra.accountant.portal.ledger.auditCols.eventDirection')}</th>
                                <th className="py-3 px-2 text-right">{t('opsExtra.accountant.portal.ledger.auditCols.commissionAmount')}</th>
                                <th className="py-3 px-2 text-right">{t('opsExtra.accountant.portal.ledger.auditCols.basisRate')}</th>
                                <th className="py-3 px-2">{t('opsExtra.accountant.portal.ledger.auditCols.snapshotStatus')}</th>
                                <th className="py-3 pl-2 pr-3">{t('opsExtra.accountant.portal.ledger.auditCols.taxRef')}</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100">
                              {commissionAudit.entries.map((entry) => {
                                const isLegacy = entry.commissionSnapshotStatus !== 'FROZEN_BOOKING_SNAPSHOT';
                                const isCredit = entry.direction.toUpperCase() === 'CREDIT';
                                return (
                                  <tr key={entry.ledgerEntryId} className="hover:bg-slate-50/80">
                                    <td className="py-3 pl-3 pr-2 text-[11px] text-slate-600">
                                      <div className="font-semibold text-slate-900">
                                        {new Date(entry.recognizedAt).toLocaleString(locale)}
                                      </div>
                                      <div className="text-[10px] text-slate-400">
                                        {t('opsExtra.accountant.portal.ledger.serviceSlotPrefix')}{' '}
                                        {entry.serviceAt ? new Date(entry.serviceAt).toLocaleString(locale) : '—'}
                                      </div>
                                    </td>
                                    <td className="py-3 px-2">
                                      <div className="font-mono text-[11px] font-bold text-slate-800">
                                        {entry.eventType}
                                      </div>
                                      <span
                                        className={`mt-0.5 inline-flex rounded-full px-2 py-0.5 text-[10px] font-bold ${
                                          isCredit
                                            ? 'bg-emerald-50 text-emerald-800'
                                            : 'bg-rose-50 text-rose-700'
                                        }`}
                                      >
                                        {entry.direction}
                                      </span>
                                    </td>
                                    <td className="py-3 px-2 text-right font-extrabold tabular-nums text-slate-900">
                                      {formatVnd(entry.amount)}
                                    </td>
                                    <td className="py-3 px-2 text-right tabular-nums">
                                      {!isLegacy && entry.commissionBasisAmount != null && entry.commissionRatePct != null ? (
                                        <div>
                                          <div className="font-semibold text-slate-900">
                                            {formatVnd(entry.commissionBasisAmount)}
                                          </div>
                                          <div className="text-[10.5px] text-emerald-700 font-bold">
                                            {entry.commissionRatePct}%
                                          </div>
                                        </div>
                                      ) : (
                                        <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-900">
                                          Legacy / Unknown
                                        </span>
                                      )}
                                    </td>
                                    <td className="py-3 px-2">
                                      <span
                                        className={`inline-flex rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                                          isLegacy
                                            ? 'bg-amber-50 text-amber-900 border border-amber-200'
                                            : 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                                        }`}
                                      >
                                        {entry.commissionSnapshotStatus}
                                      </span>
                                    </td>
                                    <td className="py-3 pl-2 pr-3 text-[10.5px] text-slate-500">
                                      <div className="font-mono font-semibold text-slate-700">
                                        {entry.taxTreatmentCode}
                                      </div>
                                      <div className="truncate max-w-[180px]" title={entry.journalId}>
                                        J: {entry.journalId}
                                      </div>
                                      {entry.bookingId && (
                                        <div className="truncate max-w-[180px]" title={entry.bookingId}>
                                          B: {entry.bookingId}
                                        </div>
                                      )}
                                    </td>
                                  </tr>
                                );
                              })}
                              {commissionAudit.entries.length === 0 && (
                                <tr>
                                  <td colSpan={6} className="py-8 text-center text-slate-400">
                                    {t('opsExtra.accountant.portal.ledger.auditEmpty')}
                                  </td>
                                </tr>
                              )}
                            </tbody>
                          </table>
                        </div>
                      </>
                    )}
                  </div>
                )}

                {ledgerSubTab === 'DOUBLE_ENTRY' && (
                <div className="rounded-3xl border border-neutral-200/90 bg-white p-6 shadow-sm">
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <div>
                      <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#16422C]">
                        <Lock className="h-3.5 w-3.5" /> {t('opsExtra.accountant.portal.ledger.doubleEntryEyebrow')}
                      </span>
                      <h2 className="mt-0.5 text-xl font-extrabold text-slate-900">
                        {t('opsExtra.accountant.portal.ledger.doubleEntryTitle')}
                      </h2>
                    </div>

                    <ActionButton
                      variant="outline"
                      onClick={() =>
                        downloadCsvUtf8(
                          `double-entry-ledger-${new Date().toISOString().slice(0, 10)}.csv`,
                          [
                            t('opsExtra.accountant.portal.csv.ledger.occurredAt'),
                            t('opsExtra.accountant.portal.csv.ledger.journalId'),
                            t('opsExtra.accountant.portal.csv.ledger.tenantName'),
                            t('opsExtra.accountant.portal.csv.ledger.accountCode'),
                            t('opsExtra.accountant.portal.csv.ledger.entryType'),
                            t('opsExtra.accountant.portal.csv.ledger.direction'),
                            t('opsExtra.accountant.portal.csv.ledger.amount'),
                          ],
                          filteredLedgerEntries.map((e) => [
                            e.occurredAt,
                            e.journalId,
                            e.tenantName,
                            e.accountCode,
                            e.entryType,
                            e.direction,
                            e.amount,
                          ])
                        )
                      }
                    >
                      <Download className="h-4 w-4" />
                      {t('opsExtra.accountant.portal.ledger.exportLedgerCsvBtn')}
                    </ActionButton>
                  </div>

                  <div className="mt-4 flex flex-wrap items-center gap-3">
                    <div className="relative flex-1 min-w-[220px]">
                      <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                      <input
                        type="text"
                        value={ledgerSearch}
                        onChange={(e) => setLedgerSearch(e.target.value)}
                        placeholder={t('opsExtra.accountant.portal.ledger.searchPlaceholder')}
                        className="w-full rounded-full border border-slate-200 bg-slate-50 py-2 pl-9 pr-4 text-xs"
                      />
                    </div>

                    <select
                      value={ledgerAccountFilter}
                      onChange={(e) => setLedgerAccountFilter(e.target.value)}
                      className="rounded-full border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold"
                    >
                      <option value="ALL">{t('opsExtra.accountant.portal.ledger.allAccountsOption')}</option>
                      {Object.entries(ACCOUNT_CODE_LABEL_KEYS).map(([code, meta]) => (
                        <option key={code} value={code}>
                          {code} — {t(meta.labelKey)}
                        </option>
                      ))}
                    </select>

                    <select
                      value={ledgerDirectionFilter}
                      onChange={(e) => setLedgerDirectionFilter(e.target.value)}
                      className="rounded-full border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold"
                    >
                      <option value="ALL">{t('opsExtra.accountant.portal.ledger.directionAllOption')}</option>
                      <option value="DEBIT">{t('opsExtra.accountant.portal.ledger.directionDebitOption')}</option>
                      <option value="CREDIT">{t('opsExtra.accountant.portal.ledger.directionCreditOption')}</option>
                    </select>
                  </div>

                  <div className="mt-4 overflow-x-auto">
                    <table className="w-full min-w-[760px] text-left text-xs tabular-nums">
                      <thead>
                        <tr className="border-b border-slate-200 bg-slate-50/80 text-[11px] font-bold uppercase text-slate-600">
                          <th className="py-3 pl-3 pr-2">{t('opsExtra.accountant.portal.ledger.doubleEntryCols.time')}</th>
                          <th className="py-3 px-2">Journal ID</th>
                          <th className="py-3 px-2">{t('opsExtra.accountant.portal.ledger.doubleEntryCols.partner')}</th>
                          <th className="py-3 px-2">{t('opsExtra.accountant.portal.ledger.doubleEntryCols.account')}</th>
                          <th className="py-3 px-2 text-center">{t('opsExtra.accountant.portal.ledger.doubleEntryCols.direction')}</th>
                          <th className="py-3 pl-2 pr-3 text-right">{t('opsExtra.accountant.portal.ledger.doubleEntryCols.amount')}</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {ledgerPageQuery.loading && (
                          <tr>
                            <td colSpan={6} className="py-8 text-center text-slate-400">
                              {isEn ? 'Loading double-entry ledger…' : 'Đang tải sổ cái kép…'}
                            </td>
                          </tr>
                        )}
                        {!ledgerPageQuery.loading && ledgerPageQuery.errorMessage && ledgerEntries.length === 0 && (
                          <tr>
                            <td colSpan={6} className="py-8 text-center text-rose-700">
                              {ledgerPageQuery.errorMessage}
                            </td>
                          </tr>
                        )}
                        {!ledgerPageQuery.loading && !ledgerPageQuery.errorMessage && filteredLedgerEntries.length === 0 && (
                          <tr>
                            <td colSpan={6} className="py-8 text-center text-slate-400">
                              {isEn
                                ? 'No double-entry journal rows match the current filter.'
                                : 'Không có bút toán sổ cái kép nào khớp bộ lọc hiện tại.'}
                            </td>
                          </tr>
                        )}
                        {filteredLedgerEntries.map((entry) => {
                          const isExpanded = expandedJournalId === entry.journalId;
                          const siblings = journalPairsMap.get(entry.journalId) ?? [];
                          return (
                            <React.Fragment key={entry.entryId}>
                              <tr
                                onClick={() =>
                                  setExpandedJournalId(isExpanded ? null : entry.journalId)
                                }
                                className="cursor-pointer hover:bg-slate-50"
                              >
                                <td className="py-3 pl-3 pr-2 text-slate-500">
                                  {formatDateTimeLocale(entry.occurredAt, locale)}
                                </td>
                                <td className="py-3 px-2 font-mono font-bold text-slate-800">
                                  <span className="inline-flex items-center gap-1">
                                    {isExpanded ? (
                                      <ChevronDown className="h-3.5 w-3.5 text-[#16422C]" />
                                    ) : (
                                      <ChevronRight className="h-3.5 w-3.5 text-slate-400" />
                                    )}
                                    {entry.journalId.slice(0, 8)}
                                  </span>
                                </td>
                                <td className="py-3 px-2 font-semibold text-slate-800">
                                  {entry.tenantName}
                                </td>
                                <td className="py-3 px-2">
                                  <span className="font-mono font-bold text-slate-900">
                                    {entry.accountCode}
                                  </span>
                                  <div className="text-[11px] text-slate-500">
                                    {ACCOUNT_CODE_LABEL_KEYS[entry.accountCode]
                                      ? t(ACCOUNT_CODE_LABEL_KEYS[entry.accountCode].labelKey)
                                      : entry.entryType}
                                  </div>
                                </td>
                                <td className="py-3 px-2 text-center">
                                  <span
                                    className={`rounded-full px-2.5 py-0.5 text-[10.5px] font-extrabold ${
                                      entry.direction === 'DEBIT'
                                        ? 'bg-sky-100 text-sky-800'
                                        : 'bg-emerald-100 text-emerald-800'
                                    }`}
                                  >
                                    {entry.direction === 'DEBIT'
                                      ? t('opsExtra.accountant.portal.ledger.debitBadge')
                                      : t('opsExtra.accountant.portal.ledger.creditBadge')}
                                  </span>
                                </td>
                                <td className="py-3 pl-2 pr-3 text-right font-extrabold text-slate-900">
                                  {formatVnd(entry.amount)}
                                </td>
                              </tr>
                              {isExpanded && siblings.length > 0 && (
                                <tr className="bg-[#F4F8F4]">
                                  <td colSpan={6} className="px-6 py-3">
                                    <div className="text-[11px] font-bold text-[#16422C] mb-1.5">
                                      {t('opsExtra.accountant.portal.ledger.journalPairTitle', {
                                        journalId: entry.journalId,
                                      })}
                                    </div>
                                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                      {siblings.map((leg) => (
                                        <div
                                          key={leg.entryId}
                                          className="flex items-center justify-between rounded-xl border border-[#16422C]/15 bg-white px-3 py-2"
                                        >
                                          <div>
                                            <span className="font-mono font-bold text-slate-800">
                                              {leg.direction}: {leg.accountCode}
                                            </span>
                                            <span className="ml-2 text-slate-400">({leg.entryType})</span>
                                          </div>
                                          <strong className="text-slate-900">
                                            {formatVnd(leg.amount)}
                                          </strong>
                                        </div>
                                      ))}
                                    </div>
                                  </td>
                                </tr>
                              )}
                            </React.Fragment>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>

                  <PaginationBar
                    className="mt-4"
                    page={ledgerPageQuery.page}
                    size={ledgerPageQuery.size}
                    totalElements={ledgerPageQuery.totalElements}
                    totalPages={ledgerPageQuery.totalPages}
                    itemCount={ledgerEntries.length}
                    hasNext={ledgerPageQuery.hasNext}
                    hasPrevious={ledgerPageQuery.hasPrevious}
                    loading={ledgerPageQuery.isFetching}
                    error={ledgerPageQuery.errorMessage}
                    onRetry={ledgerPageQuery.refresh}
                    onPageChange={ledgerPageQuery.setPage}
                    onSizeChange={ledgerPageQuery.setSize}
                    itemLabel={isEn ? 'entries' : 'bút toán'}
                  />
                </div>
                )}
              </motion.div>
            )}

            {/* ========================================================================
                TAB 6: GATEWAY_RECON — PAYOS, PARTNER TAX KYC & AUDIT
               ======================================================================== */}
            {activeTab === 'GATEWAY_RECON' && (
              <motion.div
                key="tab-gateway-recon"
                initial={prefersReducedMotion ? false : { opacity: 0, y: 14 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -10 }}
                transition={{ duration: 0.35, ease: EXPO_EASE }}
                className="space-y-6"
              >
                {/* Sub-navigation pills */}
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setGatewaySubTab('PAYOS')}
                    className={`rounded-full px-4 py-2 text-xs font-bold transition ${
                      gatewaySubTab === 'PAYOS'
                        ? 'bg-[#16422C] text-white shadow-sm'
                        : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    {t('opsExtra.accountant.portal.gateway.tabs.payOs', { count: payOsQueue.length })}
                  </button>
                  <button
                    type="button"
                    onClick={() => setGatewaySubTab('PARTNER_TAX_KYC')}
                    className={`rounded-full px-4 py-2 text-xs font-bold transition ${
                      gatewaySubTab === 'PARTNER_TAX_KYC'
                        ? 'bg-[#16422C] text-white shadow-sm'
                        : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    {t('opsExtra.accountant.portal.gateway.tabs.partnerTaxKyc')}
                  </button>
                  <button
                    type="button"
                    onClick={() => setGatewaySubTab('AUDIT_TRAIL')}
                    className={`rounded-full px-4 py-2 text-xs font-bold transition ${
                      gatewaySubTab === 'AUDIT_TRAIL'
                        ? 'bg-[#16422C] text-white shadow-sm'
                        : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    {auditLogsPageQuery.data
                      ? t('opsExtra.accountant.portal.gateway.tabs.auditTrail', {
                          count: auditLogsPageQuery.totalElements,
                        })
                      : isEn
                        ? 'Audit trail'
                        : 'Nhật ký kiểm toán'}
                  </button>
                </div>

                {gatewaySubTab === 'PAYOS' && (
                  <div className="space-y-6">
                    <PayOsReviewPanel />
                    <ComplaintReviewPanel />
                    <CustomerRefundPanel />

                  </div>
                )}

                {gatewaySubTab === 'PARTNER_TAX_KYC' && (
                  <div className="rounded-3xl border border-neutral-200/90 bg-white p-6 shadow-sm">
                    <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
                      <div>
                        <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase text-[#16422C]">
                          <ShieldCheck className="h-3.5 w-3.5" /> {t('opsExtra.accountant.portal.gateway.kyc.eyebrow')}
                        </span>
                        <h3 className="text-lg font-extrabold text-slate-900">
                          {t('opsExtra.accountant.portal.gateway.kyc.title')}
                        </h3>
                      </div>
                      <select
                        value={kycStatusFilter}
                        onChange={(e) => setKycStatusFilter(e.target.value as typeof kycStatusFilter)}
                        className="rounded-full border border-slate-200 px-3.5 py-2 text-xs font-semibold"
                      >
                        <option value="ALL">
                          {t('opsExtra.accountant.portal.gateway.kyc.filters.all', { count: kycRecords.length })}
                        </option>
                        <option value="APPROVED">{t('opsExtra.accountant.portal.gateway.kyc.filters.approved')}</option>
                        <option value="PENDING_REVIEW">{t('opsExtra.accountant.portal.gateway.kyc.filters.pending')}</option>
                        <option value="REJECTED">{t('opsExtra.accountant.portal.gateway.kyc.filters.rejected')}</option>
                      </select>
                    </div>

                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs">
                        <thead>
                          <tr className="border-b border-slate-200 text-[11px] font-bold uppercase text-slate-500">
                            <th className="py-2.5 pr-2">{t('opsExtra.accountant.portal.gateway.kyc.cols.refCode')}</th>
                            <th className="py-2.5 px-2">{t('opsExtra.accountant.portal.gateway.kyc.cols.legalEntity')}</th>
                            <th className="py-2.5 px-2">{t('opsExtra.accountant.portal.gateway.kyc.cols.taxCode')}</th>
                            <th className="py-2.5 px-2">{t('opsExtra.accountant.portal.gateway.kyc.cols.beneficiaryBank')}</th>
                            <th className="py-2.5 px-2 text-center">{t('opsExtra.accountant.portal.gateway.kyc.cols.committedRate')}</th>
                            <th className="py-2.5 pl-2 text-right">{t('opsExtra.accountant.portal.gateway.kyc.cols.status')}</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {kycRecords
                            .filter((r) => kycStatusFilter === 'ALL' || r.status === kycStatusFilter)
                            .map((r) => (
                              <tr key={r.id} className="hover:bg-slate-50">
                                <td className="py-3 pr-2 font-mono font-bold">{r.referenceCode}</td>
                                <td className="py-3 px-2">
                                  <div className="font-bold text-slate-900">{r.legalEntityName}</div>
                                  <div className="text-[11px] text-slate-500">{r.venueName}</div>
                                </td>
                                <td className="py-3 px-2 font-mono font-semibold">{r.taxCode}</td>
                                <td className="py-3 px-2">
                                  <div className="font-semibold text-slate-800">
                                    {r.bankCode} • {r.maskedBankAccountNumber}
                                  </div>
                                  <div className="text-[11px] text-slate-500">{r.bankAccountHolder}</div>
                                </td>
                                <td className="py-3 px-2 text-center font-bold text-[#16422C]">
                                  {r.acceptedCommissionRate}%
                                </td>
                                <td className="py-3 pl-2 text-right">
                                  <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[10.5px] font-bold text-slate-700">
                                    {r.status}
                                  </span>
                                </td>
                              </tr>
                            ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}

                {gatewaySubTab === 'AUDIT_TRAIL' && (
                  <div className="rounded-3xl border border-neutral-200/90 bg-white p-6 shadow-sm">
                    <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
                      <div>
                        <h3 className="text-lg font-extrabold text-slate-900">
                          {t('opsExtra.accountant.portal.gateway.auditTrail.title')}
                        </h3>
                        <p className="text-xs text-slate-500">
                          {t('opsExtra.accountant.portal.gateway.auditTrail.subtitle')}
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
                        <input
                          type="text"
                          aria-label={isEn ? 'Filter by action code (server)' : 'Lọc mã hành động (máy chủ)'}
                          value={auditActionFilter === 'ALL' ? '' : auditActionFilter}
                          onChange={(e) => setAuditActionFilter(e.target.value.trim() ? e.target.value.trim().toUpperCase() : 'ALL')}
                          placeholder={isEn ? 'Action code (server)…' : 'Mã hành động (toàn hệ thống)…'}
                          className="min-h-10 w-full sm:w-48 rounded-full border border-slate-200 bg-white px-4 py-2 text-xs font-mono"
                        />
                        <input
                          type="text"
                          aria-label={isEn ? 'Search audit logs (actor, action, tenant, details)' : 'Tìm nhật ký kiểm toán (tài khoản, hành động, đối tác, chi tiết)'}
                          value={auditSearch}
                          onChange={(e) => setAuditSearch(e.target.value)}
                          placeholder={isEn ? 'Search actor, action, tenant, details…' : 'Tìm tài khoản, hành động, đối tác, chi tiết…'}
                          className="min-h-10 w-full sm:w-auto sm:min-w-[220px] rounded-full border border-slate-200 bg-slate-50 px-4 py-2 text-xs"
                        />
                      </div>
                    </div>

                    <div className="space-y-2">
                      {auditLogsPageQuery.loading && (
                        <p className="py-8 text-center text-xs text-slate-500">
                          {isEn ? 'Loading audit trail…' : 'Đang tải nhật ký kiểm toán…'}
                        </p>
                      )}
                      {!auditLogsPageQuery.loading && auditLogsPageQuery.errorMessage && auditLogs.length === 0 && (
                        <div role="alert" className="rounded-2xl border border-rose-200 bg-rose-50 p-4 text-xs text-rose-800">
                          {auditLogsPageQuery.errorMessage}
                        </div>
                      )}
                      {!auditLogsPageQuery.loading && !auditLogsPageQuery.errorMessage && auditLogs.length === 0 && (
                        <p className="py-8 text-center text-xs text-slate-400">
                          {isEn ? 'No audit events match the current filter.' : 'Không có sự kiện kiểm toán phù hợp.'}
                        </p>
                      )}
                      {auditLogs.map((log) => {
                          const open = expandedAuditId === log.auditId;
                          return (
                            <div
                              key={log.auditId}
                              className="rounded-2xl border border-slate-200/80 bg-slate-50/60 p-3.5 text-xs"
                            >
                              <button
                                type="button"
                                aria-expanded={open}
                                onClick={() => setExpandedAuditId(open ? null : log.auditId)}
                                className="flex w-full flex-wrap items-center justify-between gap-2 text-left cursor-pointer"
                              >
                                <div className="flex flex-wrap items-center gap-2">
                                  <span className="rounded-lg bg-[#16422C] px-2 py-0.5 font-mono text-[10.5px] font-bold text-white">
                                    {log.action}
                                  </span>
                                  <span className="font-bold text-slate-800">@{log.actorUsername}</span>
                                  <span className="text-slate-500">• {log.tenantName}</span>
                                </div>
                                <span className="text-slate-400 tabular-nums">{formatDateTimeLocale(log.createdAt, locale)}</span>
                              </button>
                              {open && (
                                <pre className="mt-2.5 rounded-xl bg-slate-900 p-3 text-[11px] text-emerald-300 overflow-x-auto">
                                  {prettyJson(log.detailsJson)}
                                </pre>
                              )}
                            </div>
                          );
                        })}
                    </div>

                    <PaginationBar
                      className="mt-4"
                      page={auditLogsPageQuery.page}
                      size={auditLogsPageQuery.size}
                      totalElements={auditLogsPageQuery.totalElements}
                      totalPages={auditLogsPageQuery.totalPages}
                      itemCount={auditLogs.length}
                      hasNext={auditLogsPageQuery.hasNext}
                      hasPrevious={auditLogsPageQuery.hasPrevious}
                      loading={auditLogsPageQuery.isFetching}
                      error={auditLogsPageQuery.errorMessage}
                      onRetry={auditLogsPageQuery.refresh}
                      onPageChange={auditLogsPageQuery.setPage}
                      onSizeChange={auditLogsPageQuery.setSize}
                      itemLabel={isEn ? 'events' : 'sự kiện'}
                    />
                  </div>
                )}
              </motion.div>
            )}
          </AnimatePresence>
        )}
          </div>
        </div>
      </div>

      {/* ========================================================================
          MODAL 1: CREATE PARTNER SETTLEMENT & PAYOUT ORDER
         ======================================================================== */}
      <AnimatePresence>
        {payoutModalPartner && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm"
          >
            <motion.form
              role="dialog"
              aria-modal="true"
              aria-labelledby="accountant-payout-modal-title"
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              onSubmit={handleExecutePartnerPayout}
              className="w-full max-w-lg max-h-[90dvh] overflow-y-auto rounded-3xl border border-slate-200 bg-white p-5 sm:p-6 shadow-2xl space-y-4"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <span className="text-[11px] font-bold uppercase text-[#16422C]">
                    {isEn ? 'External Bank Payout Reconciliation' : 'Đối soát ghi sổ chuyển khoản đã chi'}
                  </span>
                  <h3 id="accountant-payout-modal-title" className="text-lg font-extrabold text-slate-900">
                    {payoutModalPartner.tenantName}
                  </h3>
                  <p className="text-xs text-slate-500 break-words">
                    {t('opsExtra.accountant.portal.payoutModal.bankLabel')}{' '}
                    <strong>{payoutModalPartner.bankCode}</strong> •{' '}
                    {t('opsExtra.accountant.portal.payoutModal.accountLabel')}{' '}
                    <strong className="font-mono">{payoutModalPartner.bankAccountNumber}</strong> ({payoutModalPartner.bankAccountHolder})
                  </p>
                </div>
                <button
                  type="button"
                  aria-label={t('opsExtra.accountant.portal.common.close')}
                  onClick={() => setPayoutModalPartner(null)}
                  className="inline-flex min-h-10 min-w-10 shrink-0 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="rounded-2xl border border-amber-200 bg-amber-50/80 px-3.5 py-2.5 text-xs leading-relaxed text-amber-950">
                {isEn
                  ? 'Ledger recording only: clicking submit records an external bank transfer you have already completed using its real bank reference. It does not send or initiate a bank transfer.'
                  : 'Chỉ ghi sổ kế toán: thao tác này ghi nhận giao dịch chuyển khoản ngân hàng bạn đã thực hiện bên ngoài kèm mã UNC thật. Hệ thống không tự động gửi lệnh chuyển tiền ngân hàng.'}
              </div>

              <div className="rounded-2xl bg-[#F4F8F4] border border-[#16422C]/15 p-3.5 text-xs space-y-1">
                <div className="flex justify-between gap-2">
                  <span>
                    {t('opsExtra.accountant.portal.payoutModal.grossPayable', {
                      rate: payoutModalPartner.commissionRatePct,
                    })}
                  </span>
                  <strong className="tabular-nums">{formatVnd(payoutModalPartner.grossPartnerPayable)}</strong>
                </div>
                <div className="flex justify-between gap-2">
                  <span>{t('opsExtra.accountant.portal.payoutModal.alreadyDisbursed')}</span>
                  <strong className="tabular-nums">{formatVnd(payoutModalPartner.alreadyDisbursed)}</strong>
                </div>
                <div className="flex justify-between gap-2 text-sm pt-1 border-t border-[#16422C]/15 text-[#16422C]">
                  <span className="font-bold">{t('opsExtra.accountant.portal.payoutModal.maxRemaining')}</span>
                  <span className="font-extrabold tabular-nums">{formatVnd(payoutModalPartner.remainingPayable)}</span>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label htmlFor="payout-amount-input" className="block text-xs font-bold text-slate-700 mb-1">
                    {t('opsExtra.accountant.portal.payoutModal.amountInputLabel')}
                  </label>
                  <input
                    id="payout-amount-input"
                    type="number"
                    required
                    min={1000}
                    max={payoutModalPartner.remainingPayable}
                    value={payoutAmount}
                    onChange={(e) => setPayoutAmount(e.target.value)}
                    className="w-full min-h-11 rounded-xl border border-slate-200 px-3 py-2 text-sm font-extrabold tabular-nums text-[#16422C]"
                  />
                </div>
                <div>
                  <label htmlFor="payout-bank-ref-input" className="block text-xs font-bold text-slate-700 mb-1">
                    {t('opsExtra.accountant.portal.payoutModal.bankRefInputLabel')} *
                  </label>
                  <input
                    id="payout-bank-ref-input"
                    type="text"
                    required
                    placeholder={isEn ? 'e.g. UNC-VCB-20261204-001' : 'VD: UNC-VCB-20261204-001'}
                    value={payoutBankRef}
                    onChange={(e) => setPayoutBankRef(e.target.value)}
                    className="w-full min-h-11 rounded-xl border border-slate-200 px-3 py-2 text-xs font-mono font-bold"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="payout-period-input" className="block text-xs font-bold text-slate-700 mb-1">
                  {t('opsExtra.accountant.portal.payoutModal.periodLabelInput')}
                </label>
                <input
                  id="payout-period-input"
                  type="text"
                  value={payoutPeriodLabel}
                  onChange={(e) => setPayoutPeriodLabel(e.target.value)}
                  className="w-full min-h-11 rounded-xl border border-slate-200 px-3 py-2 text-xs"
                />
              </div>

              <div>
                <label htmlFor="payout-note-input" className="block text-xs font-bold text-slate-700 mb-1">
                  {t('opsExtra.accountant.portal.payoutModal.journalNoteInput')}
                </label>
                <input
                  id="payout-note-input"
                  type="text"
                  value={payoutNote}
                  onChange={(e) => setPayoutNote(e.target.value)}
                  className="w-full min-h-11 rounded-xl border border-slate-200 px-3 py-2 text-xs"
                />
              </div>

              <div className="flex flex-wrap items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  disabled={payoutSubmitting}
                  onClick={() => setPayoutModalPartner(null)}
                  className="inline-flex min-h-11 items-center rounded-full border border-slate-200 px-4 py-2 text-xs font-bold text-slate-600 hover:bg-slate-50"
                >
                  {t('opsExtra.accountant.portal.common.cancel')}
                </button>
                <ActionButton type="submit" disabled={payoutSubmitting || !payoutBankRef.trim()}>
                  <FileCheck2 className="h-4 w-4" />
                  {payoutSubmitting
                    ? t('opsExtra.accountant.portal.payoutModal.submittingBtn')
                    : isEn
                      ? 'Record completed bank transfer'
                      : 'Ghi sổ khoản ngân hàng đã chi'}
                </ActionButton>
              </div>
            </motion.form>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ========================================================================
          MODAL 2: ISSUE VAT E-INVOICE
         ======================================================================== */}
      <AnimatePresence>
        {vatModalOrder && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm"
          >
            <motion.form
              role="dialog"
              aria-modal="true"
              aria-labelledby="accountant-vat-modal-title"
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              onSubmit={handleIssueVatInvoice}
              className="w-full max-w-md max-h-[90dvh] overflow-y-auto rounded-3xl border border-slate-200 bg-white p-5 sm:p-6 shadow-2xl space-y-4"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <span className="text-[11px] font-bold uppercase text-purple-700">
                    {t('opsExtra.accountant.portal.vatModal.eyebrow')}
                  </span>
                  <h3 id="accountant-vat-modal-title" className="text-lg font-extrabold text-slate-900">
                    {t('opsExtra.accountant.portal.vatModal.title', { orderCode: vatModalOrder.orderCode })}
                  </h3>
                </div>
                <button
                  type="button"
                  aria-label={t('opsExtra.accountant.portal.common.close')}
                  onClick={() => setVatModalOrder(null)}
                  className="inline-flex min-h-10 min-w-10 shrink-0 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="rounded-2xl bg-purple-50/70 border border-purple-200 p-3 text-xs space-y-1">
                <div className="flex justify-between gap-2">
                  <span>{t('opsExtra.accountant.portal.vatModal.orderGmvLabel')}</span>
                  <strong className="tabular-nums">{formatVnd(vatModalOrder.grossOrderAmount)}</strong>
                </div>
                <div className="flex justify-between gap-2">
                  <span>
                    {t('opsExtra.accountant.portal.vatModal.platformFeeLabel', {
                      rate: vatModalOrder.commissionRatePct,
                    })}
                  </span>
                  <strong className="tabular-nums">{formatVnd(vatModalOrder.platformCommissionAmount)}</strong>
                </div>
                <div className="flex justify-between gap-2 text-purple-900">
                  <span>{t('opsExtra.accountant.portal.vatModal.vat10Label')}</span>
                  <strong className="tabular-nums">
                    {isTaxUnconfigured ? t('opsExtra.accountant.portal.tax.unconfigured') : formatVnd(vatModalOrder.vatComponentAmount)}
                  </strong>
                </div>
              </div>

              <div>
                <label htmlFor="vat-invoice-number-input" className="block text-xs font-bold text-slate-700 mb-1">
                  {t('opsExtra.accountant.portal.vatModal.invoiceNumberLabel')}
                </label>
                <input
                  id="vat-invoice-number-input"
                  type="text"
                  value={vatInvoiceNumber}
                  onChange={(e) => setVatInvoiceNumber(e.target.value)}
                  placeholder={isEn ? 'e.g. 1C26TAA-000128' : 'VD: 1C26TAA-000128'}
                  className="w-full min-h-11 rounded-xl border border-slate-200 px-3 py-2 text-xs font-mono font-bold"
                />
              </div>

              <div>
                <label htmlFor="vat-company-input" className="block text-xs font-bold text-slate-700 mb-1">
                  {t('opsExtra.accountant.portal.vatModal.companyNameLabel')}
                </label>
                <input
                  id="vat-company-input"
                  type="text"
                  value={vatCompanyInput}
                  onChange={(e) => setVatCompanyInput(e.target.value)}
                  className="w-full min-h-11 rounded-xl border border-slate-200 px-3 py-2 text-xs"
                />
              </div>

              <div>
                <label htmlFor="vat-tax-code-input" className="block text-xs font-bold text-slate-700 mb-1">
                  {t('opsExtra.accountant.portal.vatModal.taxCodeLabel')}
                </label>
                <input
                  id="vat-tax-code-input"
                  type="text"
                  value={vatTaxCodeInput}
                  onChange={(e) => setVatTaxCodeInput(e.target.value)}
                  placeholder={isEn ? 'e.g. 0101234567' : 'VD: 0101234567'}
                  className="w-full min-h-11 rounded-xl border border-slate-200 px-3 py-2 text-xs font-mono"
                />
              </div>

              <div className="flex flex-wrap items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setVatModalOrder(null)}
                  className="inline-flex min-h-11 items-center rounded-full border border-slate-200 px-4 py-2 text-xs font-bold text-slate-600"
                >
                  {t('opsExtra.accountant.portal.common.close')}
                </button>
                <ActionButton type="submit" disabled={vatSubmitting || isTaxUnconfigured}>
                  <FileCheck2 className="h-4 w-4" />
                  {isTaxUnconfigured
                    ? t('opsExtra.accountant.portal.vatModal.lockedUnconfiguredBtn')
                    : vatSubmitting
                      ? t('opsExtra.accountant.portal.vatModal.issuingBtn')
                      : t('opsExtra.accountant.portal.vatModal.submitBtn')}
                </ActionButton>
              </div>
            </motion.form>
          </motion.div>
        )}
      </AnimatePresence>
    </section>
  );
};
