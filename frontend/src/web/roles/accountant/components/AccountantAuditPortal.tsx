import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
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
  Send,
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
  LessorApplicationRecord,
  OrderRevenueCalcRow,
  PartnerPayoutReceipt,
  PartnerSettlementRow,
  PlatformRevenueReport,
  ReconciliationSummary,
  SportTypeItem,
  VietQrReviewItem,
  VnPayQueryDrResult,
  VnPayRefundResult,
} from '@shared/types/marketplace';
import { formatVnd, marketplaceApi } from '@shared/api/marketplaceApi';
import type { AdminHeaderTabId } from '@web/layouts/FairwayHeader';
import { ActionButton, PillSelect } from '@shared/components/ui/FairwayControls';
import {
  AnimatedVnd,
  DASHBOARD_STAGGER_CONTAINER,
  DASHBOARD_STAGGER_ITEM,
  EXPO_EASE,
  ScrollReveal,
} from '@shared/components/ui/motionPrimitives';
import { VietQrReviewPanel } from './VietQrReviewPanel';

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

type GatewaySubTab = 'VIETQR_VNPAY' | 'PARTNER_TAX_KYC' | 'AUDIT_TRAIL';

type PeriodPreset = 'TODAY' | '7D' | '30D' | 'ALL' | 'CUSTOM';

function normalizeWorkspaceTab(tab?: AdminHeaderTabId): RevenueWorkspaceTab {
  if (tab === 'PARTNER_SETTLEMENT' || tab === 'LESSOR_INSPECTOR') return 'PARTNER_SETTLEMENT';
  if (tab === 'ORDER_REVENUE_SHEET') return 'ORDER_REVENUE_SHEET';
  if (tab === 'COMMISSION_RULES') return 'COMMISSION_RULES';
  if (tab === 'FINANCE_LEDGER') return 'FINANCE_LEDGER';
  if (tab === 'GATEWAY_RECON' || tab === 'ADMIN_KYC' || tab === 'AUDIT_TRAIL') return 'GATEWAY_RECON';
  return 'OPERATIONS';
}

function formatDateTimeVi(iso?: string | null): string {
  if (!iso) return '—';
  const ts = Date.parse(iso);
  if (Number.isNaN(ts)) return iso;
  return new Intl.DateTimeFormat('vi-VN', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Asia/Ho_Chi_Minh',
  }).format(new Date(ts));
}

function formatShortDateVi(dayIso: string): string {
  if (!dayIso) return '';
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

const ACCOUNT_CODE_LABELS: Record<string, { label: string; category: string }> = {
  GATEWAY_CLEARING: { label: 'Tài khoản Thanh toán Cổng (Gateway Clearing)', category: 'Tài sản tiền' },
  PLATFORM_ESCROW_LIABILITY: { label: 'Quỹ Ký quỹ Trung gian Giữ hộ (Escrow)', category: 'Nợ phải trả trung gian' },
  PLATFORM_COMMISSION_REVENUE: { label: 'Doanh thu Hoa hồng Hệ thống (Platform Revenue)', category: 'Doanh thu Sàn' },
  VENUE_PAYABLE: { label: 'Công nợ Phải trả Chủ sân (Partner Payable)', category: 'Công nợ đối tác' },
  CUSTOMER_REFUND_PAYABLE: { label: 'Phải trả Hoàn tiền Khách hàng', category: 'Nghĩa vụ hoàn tiền' },
  FORFEITED_DEPOSIT_REVENUE: { label: 'Doanh thu Khấu trừ Cọc phạt (Forfeited)', category: 'Doanh thu Sàn' },
};

const RECOGNITION_BADGE: Record<string, { label: string; className: string }> = {
  REALIZED: {
    label: 'Đã ghi nhận (Hoàn tất)',
    className: 'border-emerald-200 bg-emerald-50 text-emerald-800',
  },
  FORFEIT_REALIZED: {
    label: 'Đã ghi nhận từ phạt cọc',
    className: 'border-teal-200 bg-teal-50 text-teal-800',
  },
  ACCRUED: {
    label: 'Dự thu (Đã xác nhận)',
    className: 'border-amber-200 bg-amber-50 text-amber-800',
  },
  REFUNDED_ZERO: {
    label: 'Hoàn cọc (0đ doanh thu)',
    className: 'border-slate-200 bg-slate-100 text-slate-600',
  },
  REFUND_PENDING: {
    label: 'Chờ xác nhận hoàn tiền',
    className: 'border-amber-200 bg-amber-50 text-amber-800',
  },
  CANCELLED_ZERO: {
    label: 'Đã hủy · Không ghi nhận doanh thu',
    className: 'border-slate-200 bg-slate-100 text-slate-600',
  },
};

const WORKSPACE_TABS: Array<{
  id: RevenueWorkspaceTab;
  headerTab: AdminHeaderTabId;
  label: string;
  shortDesc: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  {
    id: 'OPERATIONS',
    headerTab: 'OPERATIONS',
    label: 'Tính Doanh thu Sàn',
    shortDesc: 'P&L, GMV, Hoa hồng & VAT 10%',
    icon: BarChart3,
  },
  {
    id: 'PARTNER_SETTLEMENT',
    headerTab: 'PARTNER_SETTLEMENT',
    label: 'Quyết toán Chủ sân',
    shortDesc: 'Công nợ & Lệnh giải ngân đối tác',
    icon: Landmark,
  },
  {
    id: 'ORDER_REVENUE_SHEET',
    headerTab: 'ORDER_REVENUE_SHEET',
    label: 'Bảng kê Đơn & VAT',
    shortDesc: 'Chi tiết từng đơn, HĐĐT & Mô phỏng',
    icon: Receipt,
  },
  {
    id: 'COMMISSION_RULES',
    headerTab: 'COMMISSION_RULES',
    label: 'Công thức Hoa hồng',
    shortDesc: 'Tỷ lệ %, Giá khóa vs Tiền cọc',
    icon: Percent,
  },
  {
    id: 'FINANCE_LEDGER',
    headerTab: 'FINANCE_LEDGER',
    label: 'Sổ cái Kép',
    shortDesc: 'Đối chiếu Nợ = Có bất biến',
    icon: Scale,
  },
  {
    id: 'GATEWAY_RECON',
    headerTab: 'GATEWAY_RECON',
    label: 'Đối soát Cổng & KYC',
    shortDesc: 'VietQR, VNPAY, MST & Audit',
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
  const prefersReducedMotion = useReducedMotion();
  const [internalTab, setInternalTab] = useState<RevenueWorkspaceTab>(() =>
    normalizeWorkspaceTab(controlledTab)
  );
  const [gatewaySubTab, setGatewaySubTab] = useState<GatewaySubTab>(() => {
    if (controlledTab === 'ADMIN_KYC') return 'PARTNER_TAX_KYC';
    if (controlledTab === 'AUDIT_TRAIL') return 'AUDIT_TRAIL';
    return 'VIETQR_VNPAY';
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
  const [reconciliation, setReconciliation] = useState<ReconciliationSummary | null>(null);
  const [tenants, setTenants] = useState<AdminTenantOverview[]>([]);
  const [commissionRules, setCommissionRules] = useState<AdminCommissionRule[]>([]);
  const [ledgerEntries, setLedgerEntries] = useState<AdminLedgerEntry[]>([]);
  const [vietQrQueue, setVietQrQueue] = useState<VietQrReviewItem[]>([]);
  const [kycRecords, setKycRecords] = useState<LessorApplicationRecord[]>([]);
  const [auditLogs, setAuditLogs] = useState<AdminAuditLogEntry[]>([]);

  // --- Chart Tooltip State ---
  const [hoveredDayIdx, setHoveredDayIdx] = useState<number | null>(null);

  // --- Partner Settlement Payout Modal State ---
  const [payoutModalPartner, setPayoutModalPartner] = useState<PartnerSettlementRow | null>(null);
  const [disputes, setDisputes] = useState<Awaited<ReturnType<typeof marketplaceApi.pendingSettlementDisputes>>>([]);
  const [payoutRequestId, setPayoutRequestId] = useState<string>();
  const [payoutAmount, setPayoutAmount] = useState<string>('');
  const [payoutBankRef, setPayoutBankRef] = useState<string>('');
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
  const [expandedJournalId, setExpandedJournalId] = useState<string | null>(null);

  // --- VNPAY QueryDR & Refund State ---
  const [queryTxnRef, setQueryTxnRef] = useState<string>('');
  const [queryLoading, setQueryLoading] = useState<boolean>(false);
  const [queryResult, setQueryResult] = useState<VnPayQueryDrResult | null>(null);

  const [refundTxnRef, setRefundTxnRef] = useState<string>('');
  const [refundAmount, setRefundAmount] = useState<string>('');
  const [refundType, setRefundType] = useState<'02' | '03'>('02');
  const [refundReason, setRefundReason] = useState<string>('');
  const [refundLoading, setRefundLoading] = useState<boolean>(false);
  const [refundResult, setRefundResult] = useState<VnPayRefundResult | null>(null);

  // --- KYC & Audit Filter State ---
  const [kycStatusFilter, setKycStatusFilter] = useState<'ALL' | 'PENDING_REVIEW' | 'APPROVED' | 'REJECTED'>('ALL');
  const [auditSearch, setAuditSearch] = useState<string>('');
  const [expandedAuditId, setExpandedAuditId] = useState<string | null>(null);

  // Compute ISO range for selected preset
  const computedPeriodRange = useMemo<{ from?: string; to?: string; label: string }>(() => {
    const now = new Date();
    if (periodPreset === 'TODAY') {
      const vietnamDate = new Date(now.getTime() + 7 * 3_600_000).toISOString().slice(0, 10);
      const start = new Date(`${vietnamDate}T00:00:00+07:00`);
      const end = new Date(`${vietnamDate}T23:59:59.999+07:00`);
      return { from: start.toISOString(), to: end.toISOString(), label: 'Hôm nay' };
    }
    if (periodPreset === '7D') {
      const start = new Date(now.getTime() - 7 * 86400_000);
      return { from: start.toISOString(), to: now.toISOString(), label: '7 ngày gần nhất' };
    }
    if (periodPreset === '30D') {
      const start = new Date(now.getTime() - 30 * 86400_000);
      return { from: start.toISOString(), to: now.toISOString(), label: '30 ngày gần nhất' };
    }
    if (periodPreset === 'CUSTOM' && customFromDate && customToDate) {
      const fromIso = new Date(`${customFromDate}T00:00:00+07:00`).toISOString();
      const toIso = new Date(`${customToDate}T23:59:59+07:00`).toISOString();
      return { from: fromIso, to: toIso, label: `${customFromDate} → ${customToDate}` };
    }
    return { label: 'Toàn kỳ hoạt động' };
  }, [periodPreset, customFromDate, customToDate]);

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
          ledgerRes,
          vietQrRes,
          kycRes,
          auditRes,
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
          marketplaceApi.fetchAdminLedgerEntriesStrict(tenantParam, 150),
          marketplaceApi.getVietQrReviewQueue(),
          marketplaceApi.listLessorApplicationsStrict(),
          marketplaceApi.fetchAdminAuditLogsStrict('ALL', tenantParam, 100),
        ]);

        if (revRes.status === 'fulfilled') setRevenueReport(revRes.value);
        if (reconRes.status === 'fulfilled') setReconciliation(reconRes.value);
        if (tenantsRes.status === 'fulfilled') setTenants(tenantsRes.value);
        if (rulesRes.status === 'fulfilled') setCommissionRules(rulesRes.value);
        if (ledgerRes.status === 'fulfilled') setLedgerEntries(ledgerRes.value);
        if (vietQrRes.status === 'fulfilled') setVietQrQueue(vietQrRes.value);
        if (kycRes.status === 'fulfilled') setKycRecords(kycRes.value);
        if (auditRes.status === 'fulfilled') setAuditLogs(auditRes.value);

        if (revRes.status === 'rejected') {
          setErrorBanner(
            revRes.reason instanceof Error
              ? revRes.reason.message
              : 'Không thể tải dữ liệu báo cáo doanh thu từ máy chủ.'
          );
        }
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [selectedTenantId, computedPeriodRange]
  );

  useEffect(() => {
    void marketplaceApi.pendingSettlementDisputes().then(setDisputes).catch(error => setErrorBanner(error.message));
    void loadAllRevenueData(false);
  }, [loadAllRevenueData]);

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
    return Math.max(0, headlineRevenue - headlineVat);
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

  // --- Filtered Ledger Entries ---
  const filteredLedgerEntries = useMemo(() => {
    const q = ledgerSearch.trim().toLowerCase();
    return ledgerEntries.filter((entry) => {
      if (ledgerAccountFilter !== 'ALL' && entry.accountCode !== ledgerAccountFilter) return false;
      if (ledgerDirectionFilter !== 'ALL' && entry.direction !== ledgerDirectionFilter) return false;
      if (q) {
        const hay = `${entry.journalId} ${entry.entryId} ${entry.tenantName} ${entry.accountCode} ${entry.entryType} ${entry.reservationId ?? ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [ledgerEntries, ledgerAccountFilter, ledgerDirectionFilter, ledgerSearch]);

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
    const forfeitRate = simForfeitRatePct / 100;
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
    setPayoutPeriodLabel(`Quyết toán ${computedPeriodRange.label}`);
    setPayoutNote(`Giải ngân doanh thu đặt sân đối tác ${partner.tenantName}`);
  };

  const handleExecutePartnerPayout = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payoutModalPartner) return;
    const numericAmount = Number(payoutAmount.replace(/[^0-9]/g, ''));
    if (!Number.isFinite(numericAmount) || numericAmount < 1000) {
      setErrorBanner('Số tiền giải ngân tối thiểu là 1.000₫.');
      return;
    }
    if (!payoutBankRef.trim()) {
      setErrorBanner('Vui lòng nhập mã Ủy nhiệm chi / Mã tham chiếu ngân hàng.');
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
        `Đã ghi nhận giải ngân ${formatVnd(receipt.disbursedAmount)} cho "${receipt.tenantName}" (Mã UNC: ${receipt.bankTransferRef}) vào Sổ cái Kép!`
      );
      await loadAllRevenueData(true);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Không thể ghi nhận lệnh giải ngân đối tác.');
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
    setVatNoteInput(`Xuất HĐĐT GTGT cho đơn ${order.orderCode} (${order.groupName})`);
  };

  const handleIssueVatInvoice = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!vatModalOrder?.bookingId) {
      setErrorBanner('Đơn này không có mã booking gốc để gắn hóa đơn VAT.');
      return;
    }
    if (!vatInvoiceNumber.trim()) {
      setErrorBanner('Vui lòng nhập số hóa đơn điện tử GTGT.');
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
        `Đã phát hành và lưu vết Hóa đơn Đỏ VAT số ${res.invoiceNumber} cho đơn ${vatModalOrder.orderCode}.`
      );
      await loadAllRevenueData(true);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Lỗi khi phát hành hóa đơn VAT.');
    } finally {
      setVatSubmitting(false);
    }
  };

  const handleCreateCommissionRule = async (e: React.FormEvent) => {
    e.preventDefault();
    const rate = Number(ruleRatePercent);
    if (!Number.isFinite(rate) || rate < 0 || rate > 100) {
      setErrorBanner('Tỷ lệ hoa hồng phải nằm trong khoảng 0% đến 100%.');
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
        `Đã kích hoạt công thức tính hoa hồng ${rate}% (${ruleBasis === 'LOCKED_PRICE' ? 'Trên Tổng giá khóa' : 'Trên Tiền cọc thu hộ'}) thành công.`
      );
      await loadAllRevenueData(true);
    } catch (err) {
      setErrorBanner(
        err instanceof Error
          ? err.message
          : 'Không thể tạo quy tắc hoa hồng (kiểm tra trùng lặp khoảng thời gian hiệu lực GiST).'
      );
    } finally {
      setRuleSubmitting(false);
    }
  };

  const handleRunVnPayQueryDr = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!queryTxnRef.trim()) return;
    setQueryLoading(true);
    setErrorBanner(null);
    try {
      const res = await marketplaceApi.queryVnPayTransactionStrict({ txnRef: queryTxnRef.trim() });
      setQueryResult(res);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Không thể truy vấn giao dịch VNPAY.');
    } finally {
      setQueryLoading(false);
    }
  };

  const handleRunVnPayRefund = async (e: React.FormEvent) => {
    e.preventDefault();
    const amt = Number(refundAmount);
    if (!refundTxnRef.trim() || !Number.isFinite(amt) || amt <= 0 || !refundReason.trim()) {
      setErrorBanner('Vui lòng điền đầy đủ Mã giao dịch, Số tiền hoàn và Lý do hoàn tiền.');
      return;
    }
    setRefundLoading(true);
    setErrorBanner(null);
    try {
      const res = await marketplaceApi.refundVnPayTransactionStrict({
        txnRef: refundTxnRef.trim(),
        amountVnd: amt,
        transactionType: refundType,
        createdBy: session.username || 'ketoan.san',
        orderInfo: refundReason.trim(),
      });
      setRefundResult(res);
      setSuccessBanner(`Đã thực thi lệnh hoàn tiền VNPAY cho mã ${refundTxnRef.trim()}.`);
      await loadAllRevenueData(true);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Hoàn tiền VNPAY thất bại.');
    } finally {
      setRefundLoading(false);
    }
  };

  // --- CSV Exporters ---
  const exportPlatformSummaryCsv = () => {
    if (!revenueReport) return;
    downloadCsvUtf8(
      `bao-cao-doanh-thu-he-thong-${new Date().toISOString().slice(0, 10)}.csv`,
      [
        'Ngày ghi nhận',
        'Số đơn phát sinh',
        'Tổng GMV Đặt sân (VND)',
        'Thu hộ Online (VND)',
        'Doanh thu Hoa hồng Đã ghi nhận (VND)',
        'Doanh thu Hoa hồng Dự thu (VND)',
        'Tổng Doanh thu Hệ thống (VND)',
        'Phải trả đối tác (VND)',
        'Hoàn tiền Khách hàng (VND)',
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
      `bang-quyet-toan-doi-tac-${new Date().toISOString().slice(0, 10)}.csv`,
      [
        'Mã Đối tác',
        'Tên Cơ sở Chủ sân',
        'Mã số thuế',
        'Ngân hàng thụ hưởng',
        'Số tài khoản',
        'Chủ tài khoản',
        'Tỷ lệ Hoa hồng (%)',
        'Cơ sở tính',
        'Đơn hoàn tất',
        'Đơn đã xác nhận',
        'Đơn hủy / Bỏ lịch',
        'Tổng GMV (VND)',
        'Thu hộ Online (VND)',
        'Hoàn khách (VND)',
        'Hoa hồng Sàn Đã ghi nhận (VND)',
        'Hoa hồng Dự thu (VND)',
        'Tổng Phải trả Chủ sân (VND)',
        'Đã Giải ngân (VND)',
        'Còn Phải Chi Kỳ này (VND)',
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
      `bang-ke-tinh-doanh-thu-don-hang-vat-${new Date().toISOString().slice(0, 10)}.csv`,
      [
        'Mã Đơn',
        'Khung giờ sân',
        'Cơ sở Đối tác',
        'Cụm sân',
        'Bộ môn',
        'Khách hàng',
        'SĐT',
        'Trạng thái đơn',
        'Trạng thái Ghi nhận Doanh thu',
        'Giá khóa sân (VND)',
        'Phụ phí dịch vụ (VND)',
        'Tổng giá trị đơn GMV (VND)',
        'Đã thu Online (VND)',
        'Thu thêm tại quầy (VND)',
        'Hoàn khách (VND)',
        'Phạt cọc (VND)',
        'Tỷ lệ Hoa hồng (%)',
        'Cơ sở tính',
        'Doanh thu Hoa hồng Sàn (VND)',
        'Thuế GTGT 10% (VND)',
        'Doanh thu Thuần Sàn sau thuế (VND)',
        'Công nợ chủ sân sau phí (VND)',
        'Cổng thanh toán',
        'Yêu cầu Hóa đơn VAT',
        'Đơn vị nhận HĐ VAT',
        'Mã số thuế VAT',
        'Số Hóa đơn Đã cấp',
      ],
      filteredOrderRows.map((o) => [
        o.orderCode,
        formatDateTimeVi(o.slotStart),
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
        o.needVatInvoice ? 'CÓ' : 'KHÔNG',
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
        label: 'Hoa hồng ca hoàn tất (Đã ghi nhận)',
        amount: completed,
        color: '#16422C',
        pct: Math.round((completed * 1000) / total) / 10,
      },
      {
        key: 'forfeit',
        label: 'Hoa hồng từ cọc phạt (Hủy / Bỏ lịch)',
        amount: forfeit,
        color: '#0D9488',
        pct: Math.round((forfeit * 1000) / total) / 10,
      },
      {
        key: 'accrued',
        label: 'Hoa hồng dự thu (Ca đã xác nhận)',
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
  }, [revenueReport]);

  const tenantOptions = useMemo(
    () => [
      { value: 'ALL', label: 'Toàn bộ Cơ sở trên Hệ thống' },
      ...tenants.map((t) => ({ value: t.id, label: `${t.name} (${t.commissionRatePercent}%)` })),
    ],
    [tenants]
  );

  const isLedgerBalanced = revenueReport?.doubleEntryBalanced ?? reconciliation?.doubleEntryBalanced ?? true;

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
                  Hệ thống Kế toán Doanh thu • REVENUE ACCOUNTANT
                </span>
                <span
                  className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[11px] font-medium ${
                    isLedgerBalanced
                      ? 'border-white/20 bg-white/10 text-emerald-100'
                      : 'border-amber-300/40 bg-amber-500/20 text-amber-100'
                  }`}
                >
                  {isLedgerBalanced ? '✓ Sổ cái Kép Cân bằng (Nợ = Có)' : '⚠ Cần rà soát lệch đối ứng'}
                </span>
                <span className="rounded-full border border-white/15 bg-black/25 px-3 py-1 text-[11px] text-white/80">
                  Phiên: @{session.username}
                </span>
                {revenueReport?.queryExecutionMs !== undefined && (
                  <span className="rounded-full border border-emerald-300/30 bg-emerald-400/15 px-3 py-1 text-[11px] font-semibold text-emerald-100 tabular-nums">
                    ⚡ PostgreSQL CTE: {revenueReport.queryExecutionMs}ms
                  </span>
                )}
              </div>

              <h1 className="text-2xl sm:text-[32px] font-bold tracking-[-0.025em] leading-tight text-white">
                Trung tâm Tính Doanh thu Hệ thống, Thuế GTGT & Quyết toán Đối tác
              </h1>
              <p className="max-w-3xl text-xs sm:text-sm text-emerald-100/85">
                Tổng doanh thu gộp sàn:{' '}
                <strong className="text-white">{formatVnd(revenueReport?.grossSystemRevenue ?? 0)}</strong> (Take-rate{' '}
                <strong>{revenueReport?.effectiveTakeRatePct ?? 0}% GMV</strong>) • Doanh thu thuần sau VAT 10%:{' '}
                <strong className="text-[#E7F7D4]">{formatVnd(headlineNetAfterVat)}</strong> • Công nợ chờ giải ngân:{' '}
                <strong className="text-amber-200">{formatVnd(revenueReport?.remainingPartnerPayable ?? 0)}</strong>
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
              <button
                type="button"
                onClick={exportPlatformSummaryCsv}
                disabled={!revenueReport}
                className="inline-flex items-center gap-1.5 rounded-full border border-white/25 bg-white/10 px-4 py-2 text-xs font-semibold text-white hover:bg-white/20 transition disabled:opacity-50 cursor-pointer"
              >
                <Download className="h-3.5 w-3.5" />
                Xuất Báo cáo Kỳ (CSV)
              </button>

              <button
                type="button"
                onClick={() => void loadAllRevenueData(true)}
                disabled={refreshing}
                className="inline-flex items-center gap-1.5 rounded-full bg-[#E7F7D4] px-4 py-2 text-xs font-bold text-[#16422C] hover:bg-white transition disabled:opacity-60 cursor-pointer"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} />
                {refreshing ? 'Đang tính lại...' : 'Tính lại từ DB'}
              </button>

              {onLogout && (
                <button
                  type="button"
                  onClick={onLogout}
                  className="inline-flex items-center rounded-full border border-white/25 bg-black/20 px-4 py-2 text-xs font-semibold text-white hover:bg-black/35 transition cursor-pointer"
                >
                  Đăng xuất
                </button>
              )}
            </div>
          </div>

          {/* Global Accounting Period & Partner Scope Filter Strip */}
          <div className="relative z-10 mt-5 flex flex-col gap-3 rounded-2xl border border-white/12 bg-black/20 p-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="mr-1 inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-200">
                <Calendar className="h-3.5 w-3.5" />
                Kỳ kế toán:
              </span>
              {(
                [
                  { id: 'TODAY', label: 'Hôm nay' },
                  { id: '7D', label: '7 ngày' },
                  { id: '30D', label: '30 ngày' },
                  { id: 'ALL', label: 'Toàn kỳ' },
                  { id: 'CUSTOM', label: 'Tùy chọn ngày' },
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
                ariaLabel="Chọn phạm vi cơ sở đối tác"
              />
            </div>
          </div>
        </motion.div>

        {/* Status Banners */}
        <AnimatePresence>
          {errorBanner && (
            <motion.div
              initial={{ opacity: 0, y: -8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              className="flex items-center justify-between gap-3 rounded-2xl border border-rose-200 bg-rose-50 px-5 py-3 text-xs sm:text-sm text-rose-800 shadow-xs"
            >
              <div className="flex items-center gap-2.5">
                <AlertTriangle className="h-4 w-4 shrink-0 text-rose-600" />
                <span>{errorBanner}</span>
              </div>
              <button
                type="button"
                onClick={() => setErrorBanner(null)}
                className="rounded-lg p-1 hover:bg-rose-100"
              >
                <X className="h-4 w-4" />
              </button>
            </motion.div>
          )}
          {successBanner && (
            <motion.div
              initial={{ opacity: 0, y: -8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              className="flex items-center justify-between gap-3 rounded-2xl border border-[#16422C]/30 bg-[#E7F7D4]/70 px-5 py-3 text-xs sm:text-sm font-semibold text-[#16422C] shadow-xs"
            >
              <div className="flex items-center gap-2.5">
                <CheckCircle2 className="h-4 w-4 shrink-0 text-[#16422C]" />
                <span>{successBanner}</span>
              </div>
              <button
                type="button"
                onClick={() => setSuccessBanner(null)}
                className="rounded-lg p-1 hover:bg-emerald-200/50"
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
              aria-label="Phân hệ Kế toán Doanh thu"
              className="rounded-[26px] border border-neutral-200/90 bg-white p-3.5 shadow-xs space-y-1.5"
            >
              {WORKSPACE_TABS.map((tab) => {
                const isActive = activeTab === tab.id;
                const unpaidPartners =
                  revenueReport?.partnerSettlements.filter((p) => p.remainingPayable > 0).length ?? 0;
                const badgeLabel =
                  tab.id === 'OPERATIONS'
                    ? `${revenueReport?.totalActiveOrders ?? 0} đơn`
                    : tab.id === 'PARTNER_SETTLEMENT'
                      ? unpaidPartners > 0
                        ? `${unpaidPartners} chờ chi`
                        : `${tenants.length} ĐT`
                      : tab.id === 'ORDER_REVENUE_SHEET'
                        ? (revenueReport?.vatInvoiceRequiredCount ?? 0) > 0
                          ? `${revenueReport?.vatInvoiceRequiredCount} VAT`
                          : undefined
                        : tab.id === 'COMMISSION_RULES'
                          ? `${commissionRules.length} luật`
                          : tab.id === 'FINANCE_LEDGER'
                            ? isLedgerBalanced
                              ? 'Cân bằng'
                              : 'Lệch'
                            : vietQrQueue.length > 0
                              ? `${vietQrQueue.length} treo`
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
                      <span className="text-[13px] font-bold leading-snug">{tab.label}</span>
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
                      {tab.shortDesc}
                    </p>
                  </button>
                );
              })}
            </nav>

            {/* Quick Accounting & Double-Entry Ledger Pod (matching Lessor & Admin sidebar pod) */}
            <div className="rounded-[24px] border border-neutral-200/90 bg-white p-5 shadow-xs space-y-3 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold text-[#0F172A]">Tóm tắt Chốt kỳ & Sổ cái</span>
                <span
                  className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                    isLedgerBalanced
                      ? 'bg-[#E7F7D4] text-[#16422C]'
                      : 'bg-amber-100 text-amber-800'
                  }`}
                >
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-600" />
                  {isLedgerBalanced ? 'NỢ = CÓ' : 'RÀ SOÁT'}
                </span>
              </div>

              <div className="space-y-2 border-t border-slate-100 pt-2.5 text-[11.5px]">
                <div className="flex items-center justify-between">
                  <span className="text-neutral-500">Tổng GMV kỳ này:</span>
                  <strong className="text-[#0F172A] tabular-nums">
                    {formatVnd(revenueReport?.grossMerchandiseValue ?? 0)}
                  </strong>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-neutral-500">Doanh thu Sàn gộp:</span>
                  <strong className="text-[#16422C] tabular-nums">
                    {formatVnd(revenueReport?.grossSystemRevenue ?? 0)}
                  </strong>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-neutral-500">Thuế GTGT (10%):</span>
                  <strong className="text-amber-700 tabular-nums">
                    -{formatVnd(headlineVat)}
                  </strong>
                </div>
                <div className="flex items-center justify-between border-t border-slate-100 pt-2">
                  <span className="font-bold text-[#0F172A]">Doanh thu Thuần:</span>
                  <strong className="text-[#16422C] tabular-nums">
                    {formatVnd(headlineNetAfterVat)}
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
                Mở Bàn tính Mô phỏng Doanh thu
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
                TAB 1: OPERATIONS — BẢNG TÍNH DOANH THU HỆ THỐNG (PLATFORM REVENUE P&L)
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
                        Phương pháp Kế toán Doanh thu Sàn Trung gian (Marketplace Revenue Formula)
                      </span>
                      <h2 className="mt-0.5 text-lg font-extrabold text-slate-900">
                        Thác Kết chuyển Dòng tiền Đặt sân → Doanh thu Thuần Hệ thống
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
                        Quản trị Gộp (Đã ghi nhận + Dự thu)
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
                        Chỉ doanh thu đã ghi nhận
                      </button>
                    </div>
                  </div>

                  <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-5">
                    <div className="rounded-2xl border border-slate-200/80 bg-slate-50/70 p-4">
                      <p className="text-[11px] font-bold uppercase text-slate-500">
                        1. Tổng GMV Đặt Sân
                      </p>
                      <p className="mt-1.5 text-lg font-extrabold text-slate-900">
                        {formatVnd(revenueReport.grossMerchandiseValue)}
                      </p>
                      <p className="mt-1 text-[11.5px] text-slate-500">
                        {revenueReport.totalActiveOrders} ca sân hoạt động ({revenueReport.completedOrders} hoàn tất, {revenueReport.confirmedOrders} chờ chơi)
                      </p>
                    </div>

                    <div className="rounded-2xl border border-sky-200/80 bg-sky-50/50 p-4">
                      <p className="text-[11px] font-bold uppercase text-sky-800">
                        2. Sàn Thu hộ Online (Escrow)
                      </p>
                      <p className="mt-1.5 text-lg font-extrabold text-sky-950">
                        {formatVnd(revenueReport.onlineEscrowCollected)}
                      </p>
                      <p className="mt-1 text-[11.5px] text-sky-700">
                        Khách trả thêm tại sân: {formatVnd(revenueReport.counterRemainingCash)}
                      </p>
                    </div>

                    <div className="rounded-2xl border border-emerald-200 bg-emerald-50/60 p-4">
                      <p className="text-[11px] font-bold uppercase text-emerald-800">
                        3. Doanh thu Hoa hồng Sàn
                      </p>
                      <p className="mt-1.5 text-lg font-extrabold text-emerald-950">
                        {formatVnd(headlineRevenue)}
                      </p>
                      <p className="mt-1 text-[11.5px] text-emerald-700">
                        Đã ghi nhận: {formatVnd(revenueReport.realizedPlatformRevenue)} • Dự thu: {formatVnd(revenueReport.accruedConfirmedCommission)}
                      </p>
                    </div>

                    <div className="rounded-2xl border border-amber-200 bg-amber-50/60 p-4">
                      <p className="text-[11px] font-bold uppercase text-amber-800">
                        4. Khấu trừ Thuế GTGT (10%)
                      </p>
                      <p className="mt-1.5 text-lg font-extrabold text-amber-950">
                        -{formatVnd(headlineVat)}
                      </p>
                      <p className="mt-1 text-[11.5px] text-amber-800">
                        Phí cổng TT ước tính (~1.1%): {formatVnd(revenueReport.estimatedGatewayFeeCost)}
                      </p>
                    </div>

                    <div className="rounded-2xl border-2 border-[#16422C] bg-[#16422C] p-4 text-white shadow-md">
                      <p className="text-[11px] font-bold uppercase text-emerald-200">
                        5. Doanh thu Thuần Hệ thống
                      </p>
                      <p className="mt-1.5 text-xl font-extrabold text-white">
                        {formatVnd(headlineNetAfterVat)}
                      </p>
                      <p className="mt-1 text-[11.5px] text-emerald-100/90">
                        Biên ròng sau phí cổng:{' '}
                        {formatVnd(Math.max(0, headlineNetAfterVat - revenueReport.estimatedGatewayFeeCost))}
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
                        Doanh thu Hoa hồng Đã ghi nhận
                      </span>
                      <span className="rounded-xl bg-emerald-50 p-2 text-[#16422C]">
                        <TrendingUp className="h-4 w-4" />
                      </span>
                    </div>
                    <p className="mt-3 text-2xl font-extrabold text-[#16422C]">
                      <AnimatedVnd value={revenueReport.realizedPlatformRevenue} />
                    </p>
                    <div className="mt-2 flex items-center justify-between text-xs text-slate-500">
                      <span>Ca hoàn tất: {formatVnd(revenueReport.realizedCompletedCommission)}</span>
                      <span className="font-semibold text-teal-700">
                        Phạt cọc: {formatVnd(revenueReport.realizedForfeitCommission)}
                      </span>
                    </div>
                  </motion.div>

                  <motion.div
                    variants={DASHBOARD_STAGGER_ITEM}
                    className="rounded-3xl border border-neutral-200/90 bg-white p-5 shadow-sm hover:shadow-md transition"
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
                        Doanh thu Dự thu (Pipeline)
                      </span>
                      <span className="rounded-xl bg-amber-50 p-2 text-amber-700">
                        <Clock3 className="h-4 w-4" />
                      </span>
                    </div>
                    <p className="mt-3 text-2xl font-extrabold text-amber-700">
                      <AnimatedVnd value={revenueReport.accruedConfirmedCommission} />
                    </p>
                    <div className="mt-2 flex items-center justify-between text-xs text-slate-500">
                      <span>Từ {revenueReport.confirmedOrders} đơn đã xác nhận cọc</span>
                      <button
                        type="button"
                        onClick={() => {
                          setOrderRecognitionFilter('ACCRUED');
                          selectTab('ORDER_REVENUE_SHEET');
                        }}
                        className="font-bold text-[#16422C] hover:underline"
                      >
                        Xem đơn →
                      </button>
                    </div>
                  </motion.div>

                  <motion.div
                    variants={DASHBOARD_STAGGER_ITEM}
                    className="rounded-3xl border border-neutral-200/90 bg-white p-5 shadow-sm hover:shadow-md transition"
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
                        Công nợ Quyết toán Chủ sân
                      </span>
                      <span className="rounded-xl bg-sky-50 p-2 text-sky-700">
                        <Landmark className="h-4 w-4" />
                      </span>
                    </div>
                    <p className="mt-3 text-2xl font-extrabold text-slate-900">
                      <AnimatedVnd value={revenueReport.remainingPartnerPayable} />
                    </p>
                    <div className="mt-2 flex items-center justify-between text-xs text-slate-500">
                      <span>Tổng phát sinh: {formatVnd(revenueReport.totalPartnerGrossPayable)}</span>
                      <button
                        type="button"
                        onClick={() => selectTab('PARTNER_SETTLEMENT')}
                        className="font-bold text-[#16422C] hover:underline"
                      >
                        Giải ngân →
                      </button>
                    </div>
                  </motion.div>

                  <motion.div
                    variants={DASHBOARD_STAGGER_ITEM}
                    className="rounded-3xl border border-neutral-200/90 bg-white p-5 shadow-sm hover:shadow-md transition"
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
                        Thuế GTGT Đầu ra & Hóa đơn Đỏ
                      </span>
                      <span className="rounded-xl bg-purple-50 p-2 text-purple-700">
                        <Receipt className="h-4 w-4" />
                      </span>
                    </div>
                    <p className="mt-3 text-2xl font-extrabold text-slate-900">
                      <AnimatedVnd value={revenueReport.estimatedVatPayable} />
                    </p>
                    <div className="mt-2 flex items-center justify-between text-xs text-slate-500">
                      <span>
                        HĐĐT đã cấp: {revenueReport.vatInvoiceIssuedCount}/{revenueReport.vatInvoiceRequiredCount} đơn yêu cầu
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setOnlyVatOrders(true);
                          selectTab('ORDER_REVENUE_SHEET');
                        }}
                        className="font-bold text-[#16422C] hover:underline"
                      >
                        Cấp HĐĐT →
                      </button>
                    </div>
                  </motion.div>

                  <motion.div
                    variants={DASHBOARD_STAGGER_ITEM}
                    className="rounded-3xl border border-neutral-200/90 bg-white p-5 shadow-sm hover:shadow-md transition"
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
                        Hoàn tiền & Khấu trừ Phạt cọc
                      </span>
                      <span className="rounded-xl bg-rose-50 p-2 text-rose-700">
                        <RotateCcw className="h-4 w-4" />
                      </span>
                    </div>
                    <p className="mt-3 text-2xl font-extrabold text-slate-900">
                      <AnimatedVnd value={revenueReport.totalForfeitedDeposits} />
                    </p>
                    <div className="mt-2 flex items-center justify-between text-xs text-slate-500">
                      <span>Đã hoàn khách: {formatVnd(revenueReport.totalCustomerRefunded)}</span>
                      <span>Chờ hoàn: {formatVnd(revenueReport.pendingCustomerRefunds)}</span>
                    </div>
                  </motion.div>

                  <motion.div
                    variants={DASHBOARD_STAGGER_ITEM}
                    className="rounded-3xl border border-neutral-200/90 bg-white p-5 shadow-sm hover:shadow-md transition"
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
                        Hiệu suất Take-Rate Sàn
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
                        Cấu hình % →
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
                          Biểu đồ Đối chiếu GMV Đặt sân & Doanh thu Hoa hồng theo Ngày
                        </h3>
                        <p className="text-xs text-slate-500">
                          Đường cong: Tổng GMV ca sân • Cột xanh đậm: Hoa hồng đã ghi nhận • Cột vàng: Hoa hồng dự thu
                        </p>
                      </div>
                      <div className="flex items-center gap-3 text-[11px] font-semibold">
                        <span className="inline-flex items-center gap-1.5 text-slate-700">
                          <span className="h-2.5 w-2.5 rounded-full bg-[#0E4F7E]" /> GMV Đặt sân
                        </span>
                        <span className="inline-flex items-center gap-1.5 text-slate-700">
                          <span className="h-2.5 w-2.5 rounded-sm bg-[#16422C]" /> Đã ghi nhận
                        </span>
                        <span className="inline-flex items-center gap-1.5 text-slate-700">
                          <span className="h-2.5 w-2.5 rounded-sm bg-amber-500" /> Dự thu
                        </span>
                      </div>
                    </div>

                    {chartGeometry.items.length === 0 ? (
                      <div className="flex h-60 items-center justify-center text-sm text-slate-400">
                        Chưa có dữ liệu phát sinh trong khoảng thời gian đã chọn.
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
                                    ? `${(labelVal / 1_000_000).toFixed(1)}tr`
                                    : `${Math.round(labelVal / 1000)}k`}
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
                                  {formatShortDateVi(pt.date)}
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
                              Ngày {chartGeometry.items[hoveredDayIdx].date} ({chartGeometry.items[hoveredDayIdx].ordersCount} đơn)
                            </span>
                            <span>
                              GMV: <strong>{formatVnd(chartGeometry.items[hoveredDayIdx].gmv)}</strong>
                            </span>
                            <span className="text-[#16422C]">
                              Hoa hồng đã ghi nhận:{' '}
                              <strong>{formatVnd(chartGeometry.items[hoveredDayIdx].realizedCommission)}</strong>
                            </span>
                            <span className="text-amber-700">
                              Dự thu:{' '}
                              <strong>{formatVnd(chartGeometry.items[hoveredDayIdx].accruedCommission)}</strong>
                            </span>
                            <span className="text-sky-800">
                              Trả chủ sân:{' '}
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
                          Cơ cấu Nguồn thu Hệ thống
                        </h3>
                        <PieChart className="h-4 w-4 text-[#16422C]" />
                      </div>
                      <p className="mt-0.5 text-xs text-slate-500">
                        Tỷ trọng từng cấu phần đóng góp vào Tổng Doanh thu Sàn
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
                            Tổng cộng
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
                          Phân tích Biên Doanh thu Hệ thống theo Bộ môn Thể thao
                        </h3>
                        <p className="text-xs text-slate-500">
                          So sánh sản lượng GMV, tiền thu hộ và tỷ lệ Take-rate thực tế của từng môn
                        </p>
                      </div>
                    </div>

                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs">
                        <thead>
                          <tr className="border-b border-slate-200 text-[11px] font-bold uppercase text-slate-500">
                            <th className="py-2.5 pr-3">Bộ môn</th>
                            <th className="py-2.5 px-2 text-right">Số đơn</th>
                            <th className="py-2.5 px-2 text-right">Tổng GMV</th>
                            <th className="py-2.5 px-2 text-right">Đã ghi nhận</th>
                            <th className="py-2.5 px-2 text-right">Dự thu</th>
                            <th className="py-2.5 pl-2 text-right">Tổng Hoa hồng (Take-rate)</th>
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
                                Chưa có phát sinh theo bộ môn trong kỳ này.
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
                        Lưu lượng Thanh toán Ròng qua Cổng (Gateway Clearing)
                      </h3>
                      <p className="text-xs text-slate-500">
                        Đối chiếu dòng tiền thực thu trừ hoàn tiền trên từng kênh thanh toán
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
                              {gw.provider} ({gw.transactionsCount} GD)
                            </span>
                            <span className="font-bold text-[#16422C]">
                              Ròng: {formatVnd(gw.netClearedVolume)} ({gw.sharePct}%)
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
                            <span>Thu vào: {formatVnd(gw.collectedVolume)}</span>
                            <span>Hoàn ra: {formatVnd(gw.refundedVolume)}</span>
                          </div>
                        </div>
                      ))}
                      {revenueReport.gatewayBreakdown.length === 0 && (
                        <p className="py-8 text-center text-xs text-slate-400">
                          Chưa có giao dịch cổng thanh toán trong kỳ này.
                        </p>
                      )}
                    </div>
                  </div>
                </ScrollReveal>
              </motion.div>
            )}

            {/* ========================================================================
                TAB 2: PARTNER_SETTLEMENT — QUYẾT TOÁN & GIẢI NGÂN CHỦ SÂN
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
                        Bảng Tính Công nợ & Phân chia Doanh thu Đối tác (Partner Payout Engine)
                      </span>
                      <h2 className="mt-0.5 text-xl font-extrabold text-slate-900">
                        Quyết toán Doanh thu Thu hộ, Khấu trừ Hoa hồng Sàn & Lập Lệnh Giải ngân
                      </h2>
                      <p className="mt-1 text-xs text-slate-500">
                        Công thức quyết toán chuẩn: <strong>Số dư Phải trả Chủ sân</strong> = Tiền Sàn Thu hộ (ca đã hoàn tất + cọc phạt) − Hoa hồng Hệ thống Khấu trừ − Đã giải ngân chuyển khoản.
                      </p>
                    </div>
                    <ActionButton variant="outline" onClick={exportPartnerSettlementCsv}>
                      <FileSpreadsheet className="h-4 w-4" />
                      Xuất Bảng Quyết toán Excel (CSV)
                    </ActionButton>
                  </div>

                  {lastPayoutReceipt && (
                    <div className="mt-4 rounded-2xl border border-emerald-200 bg-emerald-50/70 p-4 text-xs text-emerald-950 flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <span className="font-extrabold uppercase text-emerald-800">
                          Chứng từ Giải ngân vừa lập:
                        </span>{' '}
                        Đối tác <strong>{lastPayoutReceipt.tenantName}</strong> • Số tiền:{' '}
                        <strong>{formatVnd(lastPayoutReceipt.disbursedAmount)}</strong> • Mã UNC:{' '}
                        <code className="rounded bg-white px-1.5 py-0.5 font-mono">
                          {lastPayoutReceipt.bankTransferRef}
                        </code>{' '}
                        • Bút toán Sổ cái Kép:{' '}
                        <code className="rounded bg-white px-1.5 py-0.5 font-mono">
                          {lastPayoutReceipt.journalId.slice(0, 8)}
                        </code>
                      </div>
                      <button
                        type="button"
                        onClick={() => selectTab('FINANCE_LEDGER')}
                        className="font-bold text-[#16422C] hover:underline"
                      >
                        Kiểm tra trên Sổ cái Kép →
                      </button>
                    </div>
                  )}

                  {disputes.map(item => (
                    <div key={item.reservationId} className="my-2 rounded-xl border p-3">
                      <strong>Khoản đang tranh chấp · {item.reservationId}</strong><p>{item.reason}</p>
                      <button onClick={async () => {
                        const reason = window.prompt('Ghi kết quả đối soát và căn cứ để mở khóa khoản phải trả');
                        if (!reason?.trim()) return;
                        try {
                          await marketplaceApi.releaseDispute(item.reservationId, reason);
                          setDisputes(await marketplaceApi.pendingSettlementDisputes());
                        } catch (error) { setErrorBanner(error instanceof Error ? error.message : 'Chưa mở khóa được.'); }
                      }}>Hoàn tất đối soát và mở khóa</button>
                    </div>
                  ))}
                  {(revenueReport.pendingPayoutRequests?.length ?? 0) > 0 && (
                    <div className="mt-4 rounded-2xl border border-amber-200 bg-amber-50/80 p-4 space-y-2.5">
                      <div className="text-xs font-extrabold uppercase tracking-wider text-amber-900">
                        🔔 Yêu cầu Tất toán & Giải ngân từ Chủ sân ({revenueReport.pendingPayoutRequests.length} chờ duyệt)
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
                                • <strong className="text-slate-900">{req.tenantName}</strong> • Yêu cầu rút:{' '}
                                <strong className="text-[#16422C]">{formatVnd(req.requestedAmount)}</strong>
                                {req.note && (
                                  <span className="text-slate-500"> — "{req.note}"</span>
                                )}
                              </div>
                              <button className="rounded-xl border px-3 py-1.5" onClick={async () => {
                                const note = window.prompt('Lý do trả lại yêu cầu giải ngân');
                                if (!note?.trim()) return;
                                try {
                                  await marketplaceApi.rejectPayout(req.requestId, note.trim());
                                  await loadAllRevenueData(true);
                                } catch (error) { setErrorBanner(error instanceof Error ? error.message : 'Chưa xử lý được yêu cầu.'); }
                              }}>Trả lại yêu cầu</button>
                              {matchedPartner && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    openPartnerPayoutModal(matchedPartner);
                                    setPayoutRequestId(req.requestId);
                                    setPayoutAmount(String(req.requestedAmount));
                                    setPayoutNote(
                                      `Giải ngân theo yêu cầu ${req.requestCode} của chủ sân${req.note ? `: ${req.note}` : ''}`
                                    );
                                  }}
                                  className="rounded-xl bg-[#16422C] px-3 py-1.5 text-xs font-bold text-white hover:bg-[#1E563A] cursor-pointer"
                                >
                                  Đối soát chuyển khoản
                                </button>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  <div className="mt-5 overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead>
                        <tr className="border-b border-slate-200 bg-slate-50/80 text-[11px] font-bold uppercase text-slate-600">
                          <th className="py-3 pl-3 pr-2">Đối tác Chủ sân & MST</th>
                          <th className="py-3 px-2">Tài khoản Thụ hưởng</th>
                          <th className="py-3 px-2 text-center">Biểu phí HH</th>
                          <th className="py-3 px-2 text-center">Đơn (HT/XN/Hủy)</th>
                          <th className="py-3 px-2 text-right">Tổng GMV</th>
                          <th className="py-3 px-2 text-right">Sàn Thu hộ</th>
                          <th className="py-3 px-2 text-right text-[#16422C]">(-) Hoa hồng Sàn</th>
                          <th className="py-3 px-2 text-right">Phải trả Đối tác</th>
                          <th className="py-3 px-2 text-right">Đã giải ngân</th>
                          <th className="py-3 px-2 text-right text-amber-800">Còn phải chi</th>
                          <th className="py-3 pl-2 pr-3 text-right">Thao tác</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {revenueReport.partnerSettlements.map((p) => (
                          <tr key={p.tenantId} className="hover:bg-slate-50/80">
                            <td className="py-3.5 pl-3 pr-2">
                              <div className="font-extrabold text-slate-900">{p.tenantName}</div>
                              <div className="mt-0.5 flex items-center gap-2 text-[11px] text-slate-500">
                                <span>MST: {p.taxCode}</span>
                                {onOpenPublicShop && (
                                  <button
                                    type="button"
                                    onClick={() => onOpenPublicShop(p.tenantId)}
                                    className="inline-flex items-center gap-0.5 text-[#16422C] font-semibold hover:underline"
                                  >
                                    Gian hàng <ExternalLink className="h-2.5 w-2.5" />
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
                                {p.commissionBasis === 'LOCKED_PRICE' ? 'Giá khóa' : 'Tiền cọc'}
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
                                  : '0₫'}
                              </div>
                              {p.accruedCommission > 0 && (
                                <div className="text-[10px] text-amber-700">
                                  Dự thu: {formatVnd(p.accruedCommission)}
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
                                  {formatDateTimeVi(p.lastDisbursedAt)}
                                </div>
                              )}
                            </td>
                            <td className="py-3.5 px-2 text-right">
                              <span
                                className={`font-extrabold ${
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
                                className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold transition ${
                                  p.remainingPayable > 0
                                    ? 'bg-[#16422C] text-white hover:bg-[#1E563A] shadow-sm'
                                    : 'bg-slate-100 text-slate-400 cursor-not-allowed'
                                }`}
                              >
                                <Send className="h-3 w-3" />
                                {p.remainingPayable > 0 ? 'Chốt & Giải ngân' : 'Đã tất toán'}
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
                        Lưu trữ Bảng Quan hệ PostgreSQL (partner_settlements ⇄ ledger_journals)
                      </span>
                      <h3 className="mt-0.5 text-base font-extrabold text-slate-900">
                        Lịch sử Chứng từ Giải ngân Đối tác Đã Hạch toán ({revenueReport.settlementHistory?.length ?? 0})
                      </h3>
                    </div>
                  </div>

                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead>
                        <tr className="border-b border-slate-200 bg-slate-50/80 text-[11px] font-bold uppercase text-slate-600">
                          <th className="py-2.5 pl-3 pr-2">Mã Quyết toán</th>
                          <th className="py-2.5 px-2">Đối tác Thụ hưởng</th>
                          <th className="py-2.5 px-2">Ngân hàng & STK</th>
                          <th className="py-2.5 px-2">Mã UNC Ngân hàng</th>
                          <th className="py-2.5 px-2">Kỳ chốt</th>
                          <th className="py-2.5 px-2 text-right">Số tiền đã chi</th>
                          <th className="py-2.5 px-2 text-right">Còn lại sau chi</th>
                          <th className="py-2.5 pl-2 pr-3 text-right">Thời gian hạch toán</th>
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
                              {formatDateTimeVi(s.disbursedAt)}
                            </td>
                          </tr>
                        ))}
                        {(revenueReport.settlementHistory?.length ?? 0) === 0 && (
                          <tr>
                            <td colSpan={8} className="py-8 text-center text-slate-400">
                              Chưa có chứng từ giải ngân nào trong khoảng thời gian đã chọn.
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
                TAB 3: ORDER_REVENUE_SHEET — BẢNG KÊ TỪNG ĐƠN, HÓA ĐƠN VAT & MÔ PHỎNG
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
                           Bàn Tính Mô phỏng & Dự phóng Doanh thu Hệ thống (Interactive Revenue Simulator)
                        </h3>
                        <p className="text-xs text-slate-500">
                          Thử nghiệm kịch bản thay đổi % Hoa hồng, Cơ sở tính (Giá khóa vs Tiền cọc) và sản lượng đơn để tính Lợi nhuận thuần Sàn
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setShowSimulator((v) => !v)}
                      className="inline-flex items-center gap-1.5 rounded-full border border-[#16422C]/25 bg-[#F4F8F4] px-4 py-2 text-xs font-bold text-[#16422C] hover:bg-emerald-100/60 transition"
                    >
                      {showSimulator ? 'Thu gọn bàn tính' : 'Mở Bàn tính Mô phỏng Doanh thu'}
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
                                Sản lượng đơn dự kiến / tháng: {simMonthlyOrders} đơn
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
                                Giá khóa trung bình / ca: {formatVnd(simAvgPrice)}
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
                                Tỷ lệ đặt cọc Online: {simDepositPct}%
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
                                Tỷ lệ Hoa hồng Sàn áp dụng: {simCommissionPct}%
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
                                Tỷ lệ khách bỏ lịch / phạt cọc: {simForfeitRatePct}%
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
                                Cơ sở tính Hoa hồng:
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
                                  Trên Giá khóa (100%)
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
                                  Trên Tiền cọc ({simDepositPct}%)
                                </button>
                              </div>
                            </div>
                          </div>

                          <div className="lg:col-span-5 rounded-2xl border border-[#16422C]/20 bg-[#F4F8F4] p-4 space-y-2.5 text-xs">
                            <div className="flex justify-between">
                              <span className="text-slate-600">Dự phóng Tổng GMV tháng:</span>
                              <strong className="text-slate-900">{formatVnd(simResult.totalGmv)}</strong>
                            </div>
                            <div className="flex justify-between">
                              <span className="text-slate-600">Dòng tiền Sàn thu hộ Online:</span>
                              <strong className="text-sky-900">{formatVnd(simResult.onlineCollected)}</strong>
                            </div>
                            <div className="flex justify-between">
                              <span className="text-slate-600">
                                Doanh thu Hoa hồng Gộp ({simResult.effectiveTakeRate}% GMV):
                              </span>
                              <strong className="text-[#16422C] text-sm">
                                {formatVnd(simResult.grossPlatformRev)}
                              </strong>
                            </div>
                            <div className="flex justify-between text-amber-800">
                              <span>(-) Thuế GTGT đầu ra (10%):</span>
                              <strong>-{formatVnd(simResult.vat10)}</strong>
                            </div>
                            <div className="flex justify-between text-slate-500">
                              <span>(-) Phí cổng thanh toán (~1.1%):</span>
                              <strong>-{formatVnd(simResult.gatewayCost)}</strong>
                            </div>
                            <div className="border-t border-[#16422C]/20 pt-2 flex justify-between text-sm">
                              <span className="font-extrabold text-[#16422C]">
                                (=) Lợi nhuận Thuần Hệ thống:
                              </span>
                              <span className="font-extrabold text-[#16422C]">
                                {formatVnd(simResult.netOperatingProfit)}
                              </span>
                            </div>
                            <div className="flex justify-between text-[11px] text-slate-500 pt-1">
                              <span>Tổng thu nhập ròng phía Đối tác Chủ sân:</span>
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
                        Bảng Kê Tính Doanh thu Chi tiết Từng Đơn & Phát hành Hóa đơn Đỏ VAT
                      </span>
                      <h2 className="mt-0.5 text-xl font-extrabold text-slate-900">
                        Đối chiếu Công thức Tính Hoa hồng & Nghĩa vụ Hóa đơn GTGT theo Đơn đặt sân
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
                        Cần xuất Hóa đơn Đỏ VAT ({revenueReport.vatInvoiceRequiredCount})
                      </button>

                      <ActionButton variant="outline" onClick={exportOrderSheetCsv}>
                        <Download className="h-4 w-4" />
                        Xuất Bảng kê Đơn & VAT (CSV)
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
                        placeholder="Tìm mã ORD, tên khách, cơ sở, tên công ty hoặc MST..."
                        className="w-full rounded-full border border-slate-200 bg-slate-50 py-2 pl-9 pr-4 text-xs focus:border-[#16422C] focus:bg-white focus:outline-none"
                      />
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 text-xs">
                      {(
                        [
                          { id: 'ALL', label: 'Tất cả đơn' },
                          { id: 'REALIZED', label: 'Đã ghi nhận' },
                          { id: 'FORFEIT_REALIZED', label: 'Thu từ phạt cọc' },
                          { id: 'ACCRUED', label: 'Dự thu (Chờ check-in)' },
                          { id: 'REFUNDED_ZERO', label: 'Đã hoàn cọc' },
                          { id: 'REFUND_PENDING', label: 'Chờ hoàn tiền' },
                          { id: 'CANCELLED_ZERO', label: 'Đã hủy, không doanh thu' },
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
                          {st.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="mt-4 overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead>
                        <tr className="border-b border-slate-200 bg-slate-50/80 text-[11px] font-bold uppercase text-slate-600">
                          <th className="py-3 pl-3 pr-2">Mã Đơn & Ca sân</th>
                          <th className="py-3 px-2">Cơ sở / Cụm sân</th>
                          <th className="py-3 px-2">Khách hàng</th>
                          <th className="py-3 px-2 text-center">Ghi nhận DT</th>
                          <th className="py-3 px-2 text-right">Giá trị GMV</th>
                          <th className="py-3 px-2 text-right">Thu Online</th>
                          <th className="py-3 px-2 text-center">% HH</th>
                          <th className="py-3 px-2 text-right text-[#16422C]">Doanh thu Sàn</th>
                          <th className="py-3 px-2 text-right">Thuần sau VAT</th>
                          <th className="py-3 px-2 text-right">Phần Chủ sân</th>
                          <th className="py-3 pl-2 pr-3 text-right">Hóa đơn VAT</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {visibleOrderRows.map((o) => {
                          const badge = RECOGNITION_BADGE[o.revenueRecognitionState] ?? {
                            label: o.revenueRecognitionState,
                            className: 'border-slate-200 bg-slate-50 text-slate-700',
                          };
                          return (
                            <tr key={o.reservationId} className="hover:bg-slate-50/80">
                              <td className="py-3 pl-3 pr-2">
                                <div className="font-mono font-bold text-slate-900">{o.orderCode}</div>
                                <div className="text-[11px] text-slate-500">
                                  {formatDateTimeVi(o.slotStart)} • {o.unitNumber}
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
                                    Hoàn: {formatVnd(o.refundAmount)}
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
                                        MST: {o.vatTaxCode}
                                      </div>
                                    )}
                                  </div>
                                ) : o.needVatInvoice ? (
                                  <div>
                                    <button
                                      type="button"
                                      onClick={() => openIssueVatModal(o)}
                                      className="rounded-xl bg-purple-600 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-purple-700"
                                    >
                                      Xuất HĐĐT VAT
                                    </button>
                                    <div className="text-[10px] text-purple-700 mt-0.5 truncate max-w-[130px]">
                                      {o.vatCompanyName || o.vatTaxCode || 'Khách yêu cầu VAT'}
                                    </div>
                                  </div>
                                ) : o.bookingId ? (
                                  <button
                                    type="button"
                                    onClick={() => openIssueVatModal(o)}
                                    className="rounded-lg border border-slate-200 px-2 py-1 text-[11px] font-semibold text-slate-600 hover:bg-slate-100"
                                  >
                                    + Cấp HĐ VAT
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
                              Không có đơn đặt sân nào khớp bộ lọc hiện tại.
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                  <div className="mt-4 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-600">
                    <span role="status">
                      {filteredOrderRows.length === 0 ? '0 đơn' : `Hiển thị ${(currentOrderSheetPage - 1) * orderSheetPageSize + 1}–${Math.min(currentOrderSheetPage * orderSheetPageSize, filteredOrderRows.length)} / ${filteredOrderRows.length} đơn`}
                      {' · '}CSV xuất toàn bộ kết quả khớp bộ lọc.
                    </span>
                    <nav aria-label="Phân trang bảng kê đơn hàng" className="flex items-center gap-2">
                      <button type="button" disabled={currentOrderSheetPage <= 1} onClick={() => setOrderSheetPage(currentOrderSheetPage - 1)} className="rounded-lg border border-slate-200 px-3 py-2 font-semibold hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40">Trang trước</button>
                      <span>{currentOrderSheetPage} / {orderSheetPageCount}</span>
                      <button type="button" disabled={currentOrderSheetPage >= orderSheetPageCount} onClick={() => setOrderSheetPage(currentOrderSheetPage + 1)} className="rounded-lg border border-slate-200 px-3 py-2 font-semibold hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40">Trang sau</button>
                    </nav>
                  </div>
                </div>

                {/* Persisted VAT E-Invoices Registry (from vat_invoices DB table) */}
                <div className="rounded-3xl border border-neutral-200/90 bg-white p-6 shadow-sm">
                  <div className="mb-4">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-purple-700">
                      Lưu trữ Bảng Quan hệ PostgreSQL (vat_invoices ⇄ bookings)
                    </span>
                    <h3 className="mt-0.5 text-base font-extrabold text-slate-900">
                      Sổ Hóa đơn Điện tử GTGT Đã Phát hành ({revenueReport.vatInvoices?.length ?? 0})
                    </h3>
                  </div>

                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead>
                        <tr className="border-b border-slate-200 bg-slate-50/80 text-[11px] font-bold uppercase text-slate-600">
                          <th className="py-2.5 pl-3 pr-2">Số Hóa đơn Đỏ</th>
                          <th className="py-2.5 px-2">Mã Đơn</th>
                          <th className="py-2.5 px-2">Đơn vị Mua & MST</th>
                          <th className="py-2.5 px-2">Cơ sở cung ứng</th>
                          <th className="py-2.5 px-2 text-right">Giá trị Đơn</th>
                          <th className="py-2.5 px-2 text-right">Phí HH chịu thuế</th>
                          <th className="py-2.5 px-2 text-right text-purple-800">Thuế GTGT 10%</th>
                          <th className="py-2.5 pl-2 pr-3 text-right">Ngày cấp</th>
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
                              <div className="text-[11px] text-slate-500">MST: {inv.buyerTaxCode}</div>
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
                              {formatDateTimeVi(inv.issuedAt)}
                            </td>
                          </tr>
                        ))}
                        {(revenueReport.vatInvoices?.length ?? 0) === 0 && (
                          <tr>
                            <td colSpan={8} className="py-8 text-center text-slate-400">
                              Chưa có hóa đơn điện tử GTGT nào được phát hành trong kỳ này.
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
                TAB 4: COMMISSION_RULES — CÔNG THỨC & TỶ LỆ HOA HỒNG (UC-19)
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
                      Thiết lập Công thức Thu Doanh thu Sàn (UC-19)
                    </span>
                    <h2 className="mt-0.5 text-lg font-extrabold text-slate-900">
                      Ban hành Quy tắc & Tỷ lệ Hoa hồng Mới
                    </h2>
                    <p className="mt-1 text-xs text-slate-500">
                      PostgreSQL tự động kiểm tra ràng buộc loại trừ <code className="font-mono">EXCLUDE USING gist</code> chống chồng lấn thời gian hiệu lực trên cùng đối tác và bộ môn.
                    </p>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Phạm vi Cơ sở Đối tác
                    </label>
                    <select
                      value={ruleTenantId}
                      onChange={(e) => setRuleTenantId(e.target.value)}
                      className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs font-semibold"
                    >
                      <option value="ALL">Mặc định Toàn Sàn (Áp dụng chung)</option>
                      {tenants.map((t) => (
                        <option key={t.id} value={t.id}>
                          Riêng đối tác: {t.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Phạm vi Bộ môn Thể thao
                    </label>
                    <select
                      value={ruleSportId}
                      onChange={(e) => setRuleSportId(e.target.value)}
                      className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs font-semibold"
                    >
                      <option value="ALL">Tất cả Bộ môn Thể thao</option>
                      {sports.map((s) => (
                        <option key={s.id} value={String(s.id)}>
                          {s.name} ({s.code})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">
                        Tỷ lệ Hoa hồng Sàn (%)
                      </label>
                      <input
                        type="number"
                        step="0.5"
                        min="0"
                        max="100"
                        value={ruleRatePercent}
                        onChange={(e) => setRuleRatePercent(e.target.value)}
                        className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm font-extrabold text-[#16422C]"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">
                        Cơ sở tính Doanh thu
                      </label>
                      <select
                        value={ruleBasis}
                        onChange={(e) =>
                          setRuleBasis(e.target.value as 'LOCKED_PRICE' | 'COLLECTED_DEPOSIT')
                        }
                        className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-xs font-bold text-slate-800"
                      >
                        <option value="LOCKED_PRICE">LOCKED_PRICE (% Giá khóa ca sân)</option>
                        <option value="COLLECTED_DEPOSIT">COLLECTED_DEPOSIT (% Tiền thu hộ)</option>
                      </select>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">
                        Hiệu lực từ ngày
                      </label>
                      <input
                        type="date"
                        value={ruleEffectiveFrom}
                        onChange={(e) => setRuleEffectiveFrom(e.target.value)}
                        className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">
                        Đến hết ngày
                      </label>
                      <input
                        type="date"
                        value={ruleEffectiveTo}
                        onChange={(e) => setRuleEffectiveTo(e.target.value)}
                        className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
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
                      Áp dụng cùng tỷ lệ hoa hồng này trên khoản <strong>Tiền phạt cọc</strong> khi khách hủy muộn hoặc bỏ lịch (No-show)
                    </span>
                  </label>

                  <ActionButton type="submit" disabled={ruleSubmitting} className="w-full justify-center">
                    <Plus className="h-4 w-4" />
                    {ruleSubmitting ? 'Đang kích hoạt...' : 'Kích hoạt Quy tắc Tính Doanh thu'}
                  </ActionButton>
                </form>

                {/* Right 7 cols: Active & Historical Commission Rules */}
                <div className="lg:col-span-7 rounded-3xl border border-neutral-200/90 bg-white p-6 shadow-sm">
                  <h3 className="text-lg font-extrabold text-slate-900">
                    Danh mục Biểu phí & Công thức Hoa hồng Đang lưu hành ({commissionRules.length})
                  </h3>
                  <p className="mt-0.5 text-xs text-slate-500">
                    Thứ tự ưu tiên khớp tự động khi tính doanh thu: <strong>Đối tác + Bộ môn</strong> → <strong>Riêng Đối tác</strong> → <strong>Riêng Bộ môn</strong> → <strong>Mặc định Toàn sàn</strong>.
                  </p>

                  <div className="mt-4 overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead>
                        <tr className="border-b border-slate-200 text-[11px] font-bold uppercase text-slate-500">
                          <th className="py-2.5 pr-2">Phạm vi Đối tác</th>
                          <th className="py-2.5 px-2">Bộ môn</th>
                          <th className="py-2.5 px-2 text-center">Tỷ lệ %</th>
                          <th className="py-2.5 px-2">Cơ sở tính</th>
                          <th className="py-2.5 px-2 text-center">Phạt cọc</th>
                          <th className="py-2.5 pl-2 text-right">Trạng thái</th>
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
                                ? 'Trên Tổng giá khóa'
                                : 'Trên Tiền cọc thu hộ'}
                            </td>
                            <td className="py-3 px-2 text-center">
                              {rule.appliesToForfeit ? 'Có thu' : 'Miễn 0%'}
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
                TAB 5: FINANCE_LEDGER — SỔ CÁI KẾ TOÁN KÉP BẤT BIẾN (UC-20)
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
                <div className="rounded-3xl border border-neutral-200/90 bg-white p-6 shadow-sm">
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <div>
                      <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#16422C]">
                        <Lock className="h-3.5 w-3.5" /> Append-Only Double-Entry Ledger (Trigger PostgreSQL Chặn Sửa/Xóa)
                      </span>
                      <h2 className="mt-0.5 text-xl font-extrabold text-slate-900">
                        Sổ cái Kế toán Kép & Đối chiếu Cặp Bút toán Nợ / Có
                      </h2>
                    </div>

                    <ActionButton
                      variant="outline"
                      onClick={() =>
                        downloadCsvUtf8(
                          `so-cai-ke-toan-kep-${new Date().toISOString().slice(0, 10)}.csv`,
                          [
                            'Thời gian',
                            'Mã Bút toán (Journal)',
                            'Cơ sở',
                            'Tài khoản Kế toán',
                            'Loại bút toán',
                            'Chiều Nợ/Có',
                            'Số tiền (VND)',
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
                      Xuất Sổ cái Kép (CSV)
                    </ActionButton>
                  </div>

                  <div className="mt-4 flex flex-wrap items-center gap-3">
                    <div className="relative flex-1 min-w-[220px]">
                      <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                      <input
                        type="text"
                        value={ledgerSearch}
                        onChange={(e) => setLedgerSearch(e.target.value)}
                        placeholder="Tìm theo mã Journal, tài khoản, cơ sở..."
                        className="w-full rounded-full border border-slate-200 bg-slate-50 py-2 pl-9 pr-4 text-xs"
                      />
                    </div>

                    <select
                      value={ledgerAccountFilter}
                      onChange={(e) => setLedgerAccountFilter(e.target.value)}
                      className="rounded-full border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold"
                    >
                      <option value="ALL">Tất cả Tài khoản Kế toán</option>
                      {Object.entries(ACCOUNT_CODE_LABELS).map(([code, meta]) => (
                        <option key={code} value={code}>
                          {code} — {meta.label}
                        </option>
                      ))}
                    </select>

                    <select
                      value={ledgerDirectionFilter}
                      onChange={(e) => setLedgerDirectionFilter(e.target.value)}
                      className="rounded-full border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold"
                    >
                      <option value="ALL">Cả Nợ (DEBIT) & Có (CREDIT)</option>
                      <option value="DEBIT">Chỉ bên Nợ (DEBIT)</option>
                      <option value="CREDIT">Chỉ bên Có (CREDIT)</option>
                    </select>
                  </div>

                  <div className="mt-4 overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead>
                        <tr className="border-b border-slate-200 bg-slate-50/80 text-[11px] font-bold uppercase text-slate-600">
                          <th className="py-3 pl-3 pr-2">Thời gian</th>
                          <th className="py-3 px-2">Journal ID</th>
                          <th className="py-3 px-2">Cơ sở</th>
                          <th className="py-3 px-2">Tài khoản Kế toán</th>
                          <th className="py-3 px-2 text-center">Nợ / Có</th>
                          <th className="py-3 pl-2 pr-3 text-right">Số tiền</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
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
                                  {formatDateTimeVi(entry.occurredAt)}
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
                                    {ACCOUNT_CODE_LABELS[entry.accountCode]?.label ?? entry.entryType}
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
                                    {entry.direction === 'DEBIT' ? 'NỢ (DEBIT)' : 'CÓ (CREDIT)'}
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
                                      Chi tiết Cặp Định khoản Đối ứng của Bút toán #{entry.journalId}:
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
                </div>
              </motion.div>
            )}

            {/* ========================================================================
                TAB 6: GATEWAY_RECON — ĐỐI SOÁT VIETQR, VNPAY, HỒ SƠ THUẾ KYC & AUDIT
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
                    onClick={() => setGatewaySubTab('VIETQR_VNPAY')}
                    className={`rounded-full px-4 py-2 text-xs font-bold transition ${
                      gatewaySubTab === 'VIETQR_VNPAY'
                        ? 'bg-[#16422C] text-white shadow-sm'
                        : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    Đối soát VietQR & Hoàn tiền VNPAY ({vietQrQueue.length})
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
                    Đối chiếu Mã số thuế & Ngân hàng Đối tác (KYC)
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
                    Nhật ký Chứng từ & Giải ngân ({auditLogs.length})
                  </button>
                </div>

                {gatewaySubTab === 'VIETQR_VNPAY' && (
                  <div className="space-y-6">
                    <VietQrReviewPanel />

                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                      {/* VNPAY QueryDR */}
                      <form
                        onSubmit={handleRunVnPayQueryDr}
                        className="rounded-3xl border border-neutral-200/90 bg-white p-6 shadow-sm space-y-4"
                      >
                        <h3 className="text-base font-extrabold text-slate-900">
                          Truy vấn Trạng thái Giao dịch Gốc VNPAY (QueryDR)
                        </h3>
                        <p className="text-xs text-slate-500">
                          Đối chiếu trực tiếp trạng thái thanh toán thực tế trên cổng VNPAY khi nghi ngờ trễ IPN webhook.
                        </p>
                        <input
                          type="text"
                          value={queryTxnRef}
                          onChange={(e) => setQueryTxnRef(e.target.value)}
                          placeholder="Nhập mã vnp_TxnRef..."
                          className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-xs"
                        />
                        <ActionButton type="submit" disabled={queryLoading}>
                          <Search className="h-4 w-4" />
                          {queryLoading ? 'Đang truy vấn...' : 'Truy vấn VNPAY QueryDR'}
                        </ActionButton>
                        {queryResult && (
                          <pre className="rounded-2xl bg-slate-900 p-3.5 text-[11px] text-emerald-300 overflow-x-auto">
                            {JSON.stringify(queryResult, null, 2)}
                          </pre>
                        )}
                      </form>

                      {/* VNPAY Refund */}
                      <form
                        onSubmit={handleRunVnPayRefund}
                        className="rounded-3xl border border-neutral-200/90 bg-white p-6 shadow-sm space-y-4"
                      >
                        <h3 className="text-base font-extrabold text-slate-900">
                          Thực thi Lệnh Hoàn tiền Khách hàng qua VNPAY
                        </h3>
                        <div className="grid grid-cols-2 gap-3">
                          <input
                            type="text"
                            value={refundTxnRef}
                            onChange={(e) => setRefundTxnRef(e.target.value)}
                            placeholder="Mã giao dịch vnp_TxnRef"
                            className="rounded-xl border border-slate-200 px-3 py-2 text-xs"
                          />
                          <input
                            type="number"
                            value={refundAmount}
                            onChange={(e) => setRefundAmount(e.target.value)}
                            placeholder="Số tiền hoàn (VND)"
                            className="rounded-xl border border-slate-200 px-3 py-2 text-xs"
                          />
                        </div>
                        <div className="grid grid-cols-2 gap-3">
                          <select
                            value={refundType}
                            onChange={(e) => setRefundType(e.target.value as '02' | '03')}
                            className="rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold"
                          >
                            <option value="02">02 — Hoàn tiền toàn phần</option>
                            <option value="03">03 — Hoàn tiền một phần</option>
                          </select>
                          <input
                            type="text"
                            value={refundReason}
                            onChange={(e) => setRefundReason(e.target.value)}
                            placeholder="Lý do hoàn tiền trên chứng từ..."
                            className="rounded-xl border border-slate-200 px-3 py-2 text-xs"
                          />
                        </div>
                        <ActionButton type="submit" disabled={refundLoading}>
                          <RotateCcw className="h-4 w-4" />
                          {refundLoading ? 'Đang gửi lệnh hoàn...' : 'Thực thi Hoàn tiền & Ghi Sổ cái'}
                        </ActionButton>
                        {refundResult && (
                          <pre className="rounded-2xl bg-slate-900 p-3.5 text-[11px] text-emerald-300 overflow-x-auto">
                            {JSON.stringify(refundResult, null, 2)}
                          </pre>
                        )}
                      </form>
                    </div>
                  </div>
                )}

                {gatewaySubTab === 'PARTNER_TAX_KYC' && (
                  <div className="rounded-3xl border border-neutral-200/90 bg-white p-6 shadow-sm">
                    <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
                      <div>
                        <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase text-[#16422C]">
                          <ShieldCheck className="h-3.5 w-3.5" /> Phân tách Quyền hạn Kiểm soát Nội bộ (Chỉ Đọc Thuế & STK Thụ hưởng)
                        </span>
                        <h3 className="text-lg font-extrabold text-slate-900">
                          Hồ sơ Pháp nhân, Mã số thuế & Tài khoản Ngân hàng Nhận Quyết toán
                        </h3>
                      </div>
                      <select
                        value={kycStatusFilter}
                        onChange={(e) => setKycStatusFilter(e.target.value as typeof kycStatusFilter)}
                        className="rounded-full border border-slate-200 px-3.5 py-2 text-xs font-semibold"
                      >
                        <option value="ALL">Tất cả hồ sơ ({kycRecords.length})</option>
                        <option value="APPROVED">Đã duyệt hoạt động</option>
                        <option value="PENDING_REVIEW">Đang chờ Admin duyệt</option>
                        <option value="REJECTED">Từ chối</option>
                      </select>
                    </div>

                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs">
                        <thead>
                          <tr className="border-b border-slate-200 text-[11px] font-bold uppercase text-slate-500">
                            <th className="py-2.5 pr-2">Mã HS</th>
                            <th className="py-2.5 px-2">Pháp nhân / Hộ KD</th>
                            <th className="py-2.5 px-2">Mã số thuế</th>
                            <th className="py-2.5 px-2">Tài khoản Thụ hưởng</th>
                            <th className="py-2.5 px-2 text-center">HH Cam kết</th>
                            <th className="py-2.5 pl-2 text-right">Trạng thái</th>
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
                          Nhật ký Chứng từ Giải ngân, Phát hành Hóa đơn VAT & Kiểm toán Hệ thống
                        </h3>
                        <p className="text-xs text-slate-500">
                          Lưu vết bất biến toàn bộ thao tác tài chính, thay đổi biểu phí hoa hồng và quyết toán đối tác
                        </p>
                      </div>
                      <input
                        type="text"
                        value={auditSearch}
                        onChange={(e) => setAuditSearch(e.target.value)}
                        placeholder="Lọc hành động (VD: PARTNER_SETTLEMENT, VAT_INVOICE)..."
                        className="rounded-full border border-slate-200 bg-slate-50 px-4 py-2 text-xs min-w-[260px]"
                      />
                    </div>

                    <div className="space-y-2">
                      {auditLogs
                        .filter((a) => {
                          const q = auditSearch.trim().toLowerCase();
                          if (!q) return true;
                          return `${a.action} ${a.actorUsername} ${a.tenantName} ${a.detailsJson}`
                            .toLowerCase()
                            .includes(q);
                        })
                        .map((log) => {
                          const open = expandedAuditId === log.auditId;
                          return (
                            <div
                              key={log.auditId}
                              className="rounded-2xl border border-slate-200/80 bg-slate-50/60 p-3.5 text-xs"
                            >
                              <div
                                onClick={() => setExpandedAuditId(open ? null : log.auditId)}
                                className="flex flex-wrap items-center justify-between gap-2 cursor-pointer"
                              >
                                <div className="flex items-center gap-2">
                                  <span className="rounded-lg bg-[#16422C] px-2 py-0.5 font-mono text-[10.5px] font-bold text-white">
                                    {log.action}
                                  </span>
                                  <span className="font-bold text-slate-800">@{log.actorUsername}</span>
                                  <span className="text-slate-500">• {log.tenantName}</span>
                                </div>
                                <span className="text-slate-400">{formatDateTimeVi(log.createdAt)}</span>
                              </div>
                              {open && (
                                <pre className="mt-2.5 rounded-xl bg-slate-900 p-3 text-[11px] text-emerald-300 overflow-x-auto">
                                  {prettyJson(log.detailsJson)}
                                </pre>
                              )}
                            </div>
                          );
                        })}
                    </div>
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
          MODAL 1: LẬP LỆNH CHỐT KỲ & GIẢI NGÂN ĐỐI TÁC CHỦ SÂN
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
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              onSubmit={handleExecutePartnerPayout}
              className="w-full max-w-lg rounded-3xl border border-slate-200 bg-white p-6 shadow-2xl space-y-4"
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <span className="text-[11px] font-bold uppercase text-[#16422C]">
                    Chứng từ Giải ngân Công nợ Chủ sân (Double-Entry Payout)
                  </span>
                  <h3 className="text-lg font-extrabold text-slate-900">
                    {payoutModalPartner.tenantName}
                  </h3>
                  <p className="text-xs text-slate-500">
                    Ngân hàng: <strong>{payoutModalPartner.bankCode}</strong> • STK:{' '}
                    <strong>{payoutModalPartner.bankAccountNumber}</strong> ({payoutModalPartner.bankAccountHolder})
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setPayoutModalPartner(null)}
                  className="rounded-xl p-1.5 text-slate-400 hover:bg-slate-100"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="rounded-2xl bg-[#F4F8F4] border border-[#16422C]/15 p-3.5 text-xs space-y-1">
                <div className="flex justify-between">
                  <span>Tổng phải trả đối tác (Sau trừ hoa hồng {payoutModalPartner.commissionRatePct}%):</span>
                  <strong>{formatVnd(payoutModalPartner.grossPartnerPayable)}</strong>
                </div>
                <div className="flex justify-between">
                  <span>Đã giải ngân các đợt trước:</span>
                  <strong>{formatVnd(payoutModalPartner.alreadyDisbursed)}</strong>
                </div>
                <div className="flex justify-between text-sm pt-1 border-t border-[#16422C]/15 text-[#16422C]">
                  <span className="font-bold">Số dư tối đa có thể giải ngân kỳ này:</span>
                  <span className="font-extrabold">{formatVnd(payoutModalPartner.remainingPayable)}</span>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Số tiền giải ngân (VND)
                  </label>
                  <input
                    type="number"
                    min={1000}
                    max={payoutModalPartner.remainingPayable}
                    value={payoutAmount}
                    onChange={(e) => setPayoutAmount(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-extrabold text-[#16422C]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Mã Ủy nhiệm chi (UNC Ngân hàng)
                  </label>
                  <input
                    type="text"
                    value={payoutBankRef}
                    onChange={(e) => setPayoutBankRef(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-mono font-bold"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Nhãn Kỳ quyết toán
                </label>
                <input
                  type="text"
                  value={payoutPeriodLabel}
                  onChange={(e) => setPayoutPeriodLabel(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Diễn giải bút toán Sổ cái (Nợ VENUE_PAYABLE / Có GATEWAY_CLEARING)
                </label>
                <input
                  type="text"
                  value={payoutNote}
                  onChange={(e) => setPayoutNote(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setPayoutModalPartner(null)}
                  className="rounded-full border border-slate-200 px-4 py-2 text-xs font-bold text-slate-600 hover:bg-slate-50"
                >
                  Hủy bỏ
                </button>
                <ActionButton type="submit" disabled={payoutSubmitting}>
                  <Send className="h-4 w-4" />
                  {payoutSubmitting ? 'Đang hạch toán Sổ cái...' : 'Ghi sổ khoản ngân hàng đã chi'}
                </ActionButton>
              </div>
            </motion.form>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ========================================================================
          MODAL 2: PHÁT HÀNH HÓA ĐƠN ĐỎ ĐIỆN TỬ GTGT (VAT E-INVOICE)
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
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              onSubmit={handleIssueVatInvoice}
              className="w-full max-w-md rounded-3xl border border-slate-200 bg-white p-6 shadow-2xl space-y-4"
            >
              <div className="flex items-start justify-between">
                <div>
                  <span className="text-[11px] font-bold uppercase text-purple-700">
                    Quản lý Hóa đơn Điện tử GTGT (VAT E-Invoice)
                  </span>
                  <h3 className="text-lg font-extrabold text-slate-900">
                    Cấp Hóa đơn VAT cho Đơn {vatModalOrder.orderCode}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setVatModalOrder(null)}
                  className="rounded-xl p-1.5 text-slate-400 hover:bg-slate-100"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="rounded-2xl bg-purple-50/70 border border-purple-200 p-3 text-xs space-y-1">
                <div className="flex justify-between">
                  <span>Giá trị đơn đặt sân (GMV):</span>
                  <strong>{formatVnd(vatModalOrder.grossOrderAmount)}</strong>
                </div>
                <div className="flex justify-between">
                  <span>Phí dịch vụ Sàn ({vatModalOrder.commissionRatePct}%):</span>
                  <strong>{formatVnd(vatModalOrder.platformCommissionAmount)}</strong>
                </div>
                <div className="flex justify-between text-purple-900">
                  <span>Thuế GTGT 10% cấu thành:</span>
                  <strong>{formatVnd(vatModalOrder.vatComponentAmount)}</strong>
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Ký hiệu & Số Hóa đơn Điện tử
                </label>
                <input
                  type="text"
                  value={vatInvoiceNumber}
                  onChange={(e) => setVatInvoiceNumber(e.target.value)}
                  placeholder="VD: 1C26TAA-000128"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-mono font-bold"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Tên Đơn vị / Công ty nhận hóa đơn
                </label>
                <input
                  type="text"
                  value={vatCompanyInput}
                  onChange={(e) => setVatCompanyInput(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Mã số thuế Doanh nghiệp
                </label>
                <input
                  type="text"
                  value={vatTaxCodeInput}
                  onChange={(e) => setVatTaxCodeInput(e.target.value)}
                  placeholder="VD: 0101234567"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-mono"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setVatModalOrder(null)}
                  className="rounded-full border border-slate-200 px-4 py-2 text-xs font-bold text-slate-600"
                >
                  Đóng
                </button>
                <ActionButton type="submit" disabled={vatSubmitting}>
                  <FileCheck2 className="h-4 w-4" />
                  {vatSubmitting ? 'Đang phát hành...' : 'Lưu & Phát hành HĐĐT VAT'}
                </ActionButton>
              </div>
            </motion.form>
          </motion.div>
        )}
      </AnimatePresence>
    </section>
  );
};
