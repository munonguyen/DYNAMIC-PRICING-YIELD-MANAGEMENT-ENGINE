import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { useTranslation } from 'react-i18next';
import {
  Building2,
  CheckCircle2,
  FileCheck2,
  Landmark,
  MapPin,
  Search,
  ShieldAlert,
  ShieldCheck,
  UserCheck,
  X,
  XCircle,
} from 'lucide-react';
import type { LessorApplicationRecord } from '@shared/types/marketplace';
import { fetchLessorApplicationsPage } from '@shared/api/paginationApi';
import { usePaginatedQuery } from '@shared/hooks/usePaginatedQuery';
import { ActionButton } from '@shared/components/ui/FairwayControls';
import { PaginationBar } from '@shared/components/ui/PaginationBar';
import { EXPO_EASE } from '@shared/components/ui/motionPrimitives';

interface AdminKycReviewPanelProps {
  kycQueue: LessorApplicationRecord[];
  isAdmin: boolean;
  reviewingId: string | null;
  onReviewApplication: (
    id: string,
    decision: 'APPROVED' | 'REJECTED',
    customNote?: string
  ) => Promise<void> | void;
}

const PROPERTY_TYPE_LABEL_KEYS: Record<string, string> = {
  OWNERSHIP_CERT: 'opsExtra.admin.kycPanel.propertyTypes.ownershipCert',
  LEASE_WITH_SUBLEASE: 'opsExtra.admin.kycPanel.propertyTypes.leaseWithSublease',
  AUTHORIZATION_DOC: 'opsExtra.admin.kycPanel.propertyTypes.authorizationDoc',
};

const BUSINESS_TYPE_LABEL_KEYS: Record<string, string> = {
  ENTERPRISE: 'opsExtra.admin.kycPanel.businessTypes.enterprise',
  HOUSEHOLD_BUSINESS: 'opsExtra.admin.kycPanel.businessTypes.householdBusiness',
};

function formatDateLabel(raw?: string | null, locale = 'vi-VN'): string {
  if (!raw) return '—';
  const parsed = new Date(raw);
  if (Number.isNaN(parsed.getTime())) return raw;
  return parsed.toLocaleDateString(locale, {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
}

function formatDateTimeLabel(raw?: string | null, locale = 'vi-VN'): string {
  if (!raw) return '—';
  const parsed = new Date(raw);
  if (Number.isNaN(parsed.getTime())) return raw;
  return parsed.toLocaleString(locale, {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export const AdminKycReviewPanel: React.FC<AdminKycReviewPanelProps> = ({
  isAdmin,
  reviewingId,
  onReviewApplication,
}) => {
  const { t, i18n } = useTranslation();
  const isVi = !i18n.resolvedLanguage?.startsWith('en');
  const locale = isVi ? 'vi-VN' : 'en-US';
  const [statusFilter, setStatusFilter] = useState<
    'ALL' | 'PENDING_REVIEW' | 'APPROVED' | 'REJECTED'
  >('ALL');
  const [searchInput, setSearchInput] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [countsRevision, setCountsRevision] = useState(0);
  const [counts, setCounts] = useState({
    all: 0,
    pending: 0,
    approved: 0,
    rejected: 0,
  });
  const [selectedApp, setSelectedApp] = useState<LessorApplicationRecord | null>(null);
  const [noteById, setNoteById] = useState<Record<string, string>>({});
  const [rejectErrorById, setRejectErrorById] = useState<Record<string, string>>({});

  useEffect(() => {
    const timer = window.setTimeout(() => setSearchQuery(searchInput.trim()), 250);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  const kycQuery = usePaginatedQuery<LessorApplicationRecord, { status: string; q: string }>({
    filters: { status: statusFilter, q: searchQuery },
    initialSize: 20,
    fetcher: ({ page, size, filters, signal }) =>
      fetchLessorApplicationsPage({
        page,
        size,
        status: filters.status === 'ALL' ? undefined : filters.status,
        q: filters.q || undefined,
        signal,
      }),
  });

  useEffect(() => {
    const controller = new AbortController();
    Promise.all([
      fetchLessorApplicationsPage({ page: 0, size: 1, signal: controller.signal }),
      fetchLessorApplicationsPage({ page: 0, size: 1, status: 'PENDING_REVIEW', signal: controller.signal }),
      fetchLessorApplicationsPage({ page: 0, size: 1, status: 'APPROVED', signal: controller.signal }),
      fetchLessorApplicationsPage({ page: 0, size: 1, status: 'REJECTED', signal: controller.signal }),
    ])
      .then(([allPage, pendingPage, approvedPage, rejectedPage]) => {
        if (!controller.signal.aborted) {
          setCounts({
            all: allPage.totalElements,
            pending: pendingPage.totalElements,
            approved: approvedPage.totalElements,
            rejected: rejectedPage.totalElements,
          });
        }
      })
      .catch(() => {
        // Keep previous counts; main paginated list surfaces load errors explicitly.
      });
    return () => controller.abort();
  }, [countsRevision]);

  const filteredQueue = kycQuery.items;

  useEffect(() => {
    if (!selectedApp) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && reviewingId !== selectedApp.id) {
        setSelectedApp(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectedApp, reviewingId]);

  const submitDecision = async (
    itemId: string,
    decision: 'APPROVED' | 'REJECTED',
    closeModalOnSuccess = false
  ) => {
    const trimmed = (noteById[itemId] ?? '').trim();
    if (decision === 'REJECTED' && trimmed.length < 3) {
      setRejectErrorById((prev) => ({
        ...prev,
        [itemId]: isVi
          ? 'Vui lòng nhập lý do từ chối (tối thiểu 3 ký tự) trước khi từ chối hồ sơ.'
          : 'Please enter a rejection reason (at least 3 characters) before declining.',
      }));
      return;
    }
    setRejectErrorById((prev) => ({ ...prev, [itemId]: '' }));
    await Promise.resolve(onReviewApplication(itemId, decision, trimmed || undefined));
    if (statusFilter === 'PENDING_REVIEW') {
      kycQuery.handleRowsRemoved(1);
    } else {
      kycQuery.refresh();
    }
    setCountsRevision((v) => v + 1);
    if (closeModalOnSuccess) {
      setSelectedApp(null);
    }
  };

  const resolvePropertyTypeLabel = (type: string) =>
    PROPERTY_TYPE_LABEL_KEYS[type] ? t(PROPERTY_TYPE_LABEL_KEYS[type]) : type;
  const resolveBusinessTypeLabel = (type: string) =>
    BUSINESS_TYPE_LABEL_KEYS[type] ? t(BUSINESS_TYPE_LABEL_KEYS[type]) : type;

  const renderChecklist = (item: LessorApplicationRecord) => [
    {
      label: t('opsExtra.admin.kycPanel.checklist.otp.label'),
      ok: item.otpVerified,
      detail: item.contactPhone
        ? t('opsExtra.admin.kycPanel.checklist.otp.phoneDetail', { phone: item.contactPhone })
        : t('opsExtra.admin.kycPanel.checklist.otp.verifiedDetail'),
    },
    {
      label: t('opsExtra.admin.kycPanel.checklist.taxLicense.label'),
      ok: Boolean(item.taxCode && item.businessLicenseNumber),
      detail: t('opsExtra.admin.kycPanel.checklist.taxLicense.detail', {
        taxCode: item.taxCode,
        licenseNumber: item.businessLicenseNumber,
      }),
    },
    {
      label: t('opsExtra.admin.kycPanel.checklist.representative.label'),
      ok: Boolean(item.representativeFullName && item.maskedCccdNumber),
      detail: `${item.representativeFullName} (${item.maskedCccdNumber})`,
    },
    {
      label: t('opsExtra.admin.kycPanel.checklist.property.label'),
      ok: Boolean(item.propertyDocumentNumber),
      detail: t('opsExtra.admin.kycPanel.checklist.property.detail', {
        type: resolvePropertyTypeLabel(item.propertyRightType),
        docNumber: item.propertyDocumentNumber,
      }),
    },
    {
      label: t('opsExtra.admin.kycPanel.checklist.safety.label'),
      ok: Boolean(
        item.pcccCertificateNumber &&
          item.fireSafetyConfirmed === true &&
          item.sportSafetyConfirmed === true
      ),
      detail: t('opsExtra.admin.kycPanel.checklist.safety.detail', {
        cert: item.pcccCertificateNumber || '—',
      }),
    },
    {
      label: t('opsExtra.admin.kycPanel.checklist.bank.label'),
      ok: Boolean(item.bankCode && item.maskedBankAccountNumber && item.bankAccountHolder),
      detail: `${item.bankCode} • ${item.maskedBankAccountNumber} (${item.bankAccountHolder})`,
    },
    {
      label: t('opsExtra.admin.kycPanel.checklist.risk.label'),
      ok: item.riskScore < 40,
      detail: t('opsExtra.admin.kycPanel.checklist.risk.detail', {
        score: item.riskScore,
        flags: item.internalRiskFlags || 'CLEAN',
      }),
    },
  ];

  return (
    <div className="space-y-5">
      {/* HEADER + FILTERS + SEARCH */}
      <div className="rounded-[26px] border border-neutral-200/90 bg-white p-6 shadow-xs space-y-4">
        <div className="flex flex-col gap-3 border-b border-neutral-100 pb-4 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[#0E4F7E]">
              <ShieldCheck className="h-3.5 w-3.5" />
              {t('opsExtra.admin.kycPanel.header.eyebrow')}
            </span>
            <h3 className="mt-0.5 text-xl font-bold text-[#0F172A]">
              {t('opsExtra.admin.kycPanel.header.title', { count: kycQuery.totalElements })}
            </h3>
            <p className="mt-0.5 text-xs text-neutral-500">
              {t('opsExtra.admin.kycPanel.header.subtitle')}
            </p>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {[
              { id: 'ALL', label: t('opsExtra.admin.kycPanel.filters.all', { count: counts.all }) },
              { id: 'PENDING_REVIEW', label: t('opsExtra.admin.kycPanel.filters.pending', { count: counts.pending }) },
              { id: 'APPROVED', label: t('opsExtra.admin.kycPanel.filters.approved', { count: counts.approved }) },
              { id: 'REJECTED', label: t('opsExtra.admin.kycPanel.filters.rejected', { count: counts.rejected }) },
            ].map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setStatusFilter(f.id as typeof statusFilter)}
                className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition cursor-pointer ${
                  statusFilter === f.id
                    ? 'bg-[#0A192F] text-white'
                    : 'bg-[#F1F5F9] text-neutral-600 hover:text-[#0F172A]'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>

        <div className="relative max-w-md">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-neutral-400" />
          <input
            type="text"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder={t('opsExtra.admin.kycPanel.searchPlaceholder')}
            className="w-full rounded-xl border border-neutral-200 bg-[#F8FAFC] py-2 pl-10 pr-4 text-xs text-[#0F172A] focus:border-[#0E4F7E] focus:outline-none"
          />
        </div>
      </div>

      {/* FULL-DETAIL KYC APPLICATION CARDS */}
      {kycQuery.loading ? (
        <div className="rounded-[24px] border border-neutral-200 bg-white p-8 text-center text-xs text-neutral-500">
          {isVi ? 'Đang tải hồ sơ KYC…' : 'Loading KYC applications…'}
        </div>
      ) : kycQuery.errorMessage && filteredQueue.length === 0 ? (
        <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-[24px] border border-rose-200 bg-rose-50 px-5 py-4 text-xs text-rose-900">
          <span>{kycQuery.errorMessage}</span>
          <ActionButton variant="outline" size="sm" onClick={kycQuery.refresh}>
            {isVi ? 'Thử lại' : 'Retry'}
          </ActionButton>
        </div>
      ) : filteredQueue.length === 0 ? (
        <div className="rounded-[24px] border border-dashed border-neutral-200 bg-white p-8 text-center text-xs text-neutral-500">
          {t('opsExtra.admin.kycPanel.empty')}
        </div>
      ) : (
        <div className="space-y-4">
          {filteredQueue.map((item) => {
            const sportsList = item.sportCodes
              .split(',')
              .map((s) => s.trim())
              .filter(Boolean);
            const noteVal = noteById[item.id] ?? '';

            return (
              <div
                key={item.id}
                className="overflow-hidden rounded-[26px] border border-neutral-200/90 bg-white shadow-xs"
              >
                {/* Card Top Header */}
                <div className="flex flex-col gap-3 border-b border-neutral-100 bg-[#F8FAFC] px-6 py-4 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded-lg bg-[#0A192F] px-2.5 py-1 font-mono text-[11px] font-bold text-white">
                      {item.referenceCode}
                    </span>
                    <h4 className="text-base font-bold text-[#0F172A]">{item.venueName}</h4>
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-[10.5px] font-bold ${
                        item.status === 'APPROVED'
                          ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                          : item.status === 'REJECTED'
                            ? 'bg-rose-100 text-rose-700 border border-rose-200'
                            : 'bg-amber-100 text-amber-900 border border-amber-200'
                      }`}
                    >
                      {item.status === 'PENDING_REVIEW'
                        ? t('opsExtra.admin.kycPanel.status.pending')
                        : item.status === 'APPROVED'
                          ? t('opsExtra.admin.kycPanel.status.approved')
                          : t('opsExtra.admin.kycPanel.status.rejected')}
                    </span>
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-[10.5px] font-bold tabular-nums ${
                        item.riskScore >= 40
                          ? 'bg-rose-100 text-rose-700'
                          : item.riskScore > 0
                            ? 'bg-amber-100 text-amber-900'
                            : 'bg-teal-50 text-[#0F766E]'
                      }`}
                    >
                      Risk Score: {item.riskScore}/100
                    </span>
                    {item.otpVerified && (
                      <span className="rounded-full bg-[#E6F1F8] px-2.5 py-0.5 text-[10.5px] font-semibold text-[#0E4F7E]">
                        {t('opsExtra.admin.kycPanel.otpVerifiedBadge')}
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-2 text-xs">
                    <span className="text-[11px] text-neutral-500">
                      {t('opsExtra.admin.kycPanel.submittedAt', {
                        date: formatDateTimeLabel(item.createdAt, locale),
                      })}
                    </span>
                    <button
                      type="button"
                      onClick={() => setSelectedApp(item)}
                      className="rounded-xl border border-[#0E4F7E]/30 bg-white px-3 py-1.5 font-bold text-[#0E4F7E] hover:bg-[#E6F1F8] transition cursor-pointer"
                    >
                      {t('opsExtra.admin.kycPanel.inspectFullBtn')}
                    </button>
                  </div>
                </div>

                {/* Structured 3-Column Complete Partner Information Grid */}
                <div className="grid grid-cols-1 gap-4 p-6 lg:grid-cols-3 text-xs">
                  {/* Block 1: Legal Entity & Representative */}
                  <div className="rounded-2xl border border-neutral-200/80 bg-[#F8FAFC] p-4 space-y-2">
                    <div className="flex items-center gap-1.5 font-bold text-[#0E4F7E]">
                      <UserCheck className="h-4 w-4" />
                      <span>{t('opsExtra.admin.kycPanel.blocks.entityTitle')}</span>
                    </div>
                    <div className="space-y-1 text-neutral-700">
                      <div>
                        <span className="text-neutral-500">{t('opsExtra.admin.kycPanel.fields.businessType')}</span>{' '}
                        <strong>{resolveBusinessTypeLabel(item.businessType)}</strong>
                      </div>
                      <div>
                        <span className="text-neutral-500">{t('opsExtra.admin.kycPanel.fields.legalEntity')}</span>{' '}
                        <strong className="text-[#0F172A]">{item.legalEntityName}</strong>
                      </div>
                      <div>
                        <span className="text-neutral-500">{t('opsExtra.admin.kycPanel.fields.legalRep')}</span>{' '}
                        <strong>{item.representativeFullName}</strong>
                        {item.representativeDob ? ` (${formatDateLabel(item.representativeDob, locale)})` : ''}
                      </div>
                      <div>
                        <span className="text-neutral-500">{t('opsExtra.admin.kycPanel.fields.idCard')}</span>{' '}
                        <code className="font-semibold text-[#0F172A]">{item.maskedCccdNumber}</code>
                        {item.cccdIssueDate
                          ? ` • ${t('opsExtra.admin.kycPanel.fields.issuedLabel')} ${formatDateLabel(item.cccdIssueDate, locale)}`
                          : ''}
                      </div>
                      <div>
                        <span className="text-neutral-500">{t('opsExtra.admin.kycPanel.fields.taxLicense')}</span>{' '}
                        <strong>{item.taxCode}</strong> / {item.businessLicenseNumber}
                      </div>
                      {(item.contactPhone || item.contactEmail) && (
                        <div className="pt-1 border-t border-neutral-200/70 text-[11px]">
                          {t('opsExtra.admin.kycPanel.fields.contact')} <strong>{item.contactPhone || '—'}</strong> •{' '}
                          <span className="text-[#0E4F7E]">{item.contactEmail || '—'}</span>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Block 2: Venue Location, Property Rights & Fire Safety */}
                  <div className="rounded-2xl border border-neutral-200/80 bg-[#F8FAFC] p-4 space-y-2">
                    <div className="flex items-center gap-1.5 font-bold text-[#0F766E]">
                      <MapPin className="h-4 w-4" />
                      <span>{t('opsExtra.admin.kycPanel.blocks.venueTitle')}</span>
                    </div>
                    <div className="space-y-1 text-neutral-700">
                      <div>
                        <span className="text-neutral-500">{t('opsExtra.admin.kycPanel.fields.venueAddress')}</span>{' '}
                        <strong className="text-[#0F172A]">
                          {item.venueAddress}, {item.district}, {item.city}
                        </strong>
                      </div>
                      <div className="flex flex-wrap items-center gap-1 pt-0.5">
                        <span className="text-neutral-500 mr-1">{t('opsExtra.admin.kycPanel.fields.scale')}</span>
                        <strong className="text-[#0F172A]">
                          {t('opsExtra.admin.kycPanel.fields.physicalCourtsCount', { count: item.totalCourts })}
                        </strong>
                        {sportsList.map((sp) => (
                          <span
                            key={sp}
                            className="rounded-md bg-[#E6F1F8] px-1.5 py-0.5 text-[10px] font-bold text-[#0E4F7E]"
                          >
                            {sp}
                          </span>
                        ))}
                      </div>
                      <div>
                        <span className="text-neutral-500">{t('opsExtra.admin.kycPanel.fields.usageRight')}</span>{' '}
                        <strong>
                          {resolvePropertyTypeLabel(item.propertyRightType)}
                        </strong>
                      </div>
                      <div>
                        <span className="text-neutral-500">{t('opsExtra.admin.kycPanel.fields.propertyDocNumber')}</span>{' '}
                        <strong>{item.propertyDocumentNumber}</strong>
                        {item.propertyExpiryDate
                          ? ` (${t('opsExtra.admin.kycPanel.fields.expiryShort', {
                              date: formatDateLabel(item.propertyExpiryDate, locale),
                            })})`
                          : ` (${t('opsExtra.admin.kycPanel.fields.longTermOwner')})`}
                      </div>
                      <div>
                        <span className="text-neutral-500">{t('opsExtra.admin.kycPanel.fields.fireSafetyCert')}</span>{' '}
                        <strong className="text-[#0F766E]">{item.pcccCertificateNumber}</strong>
                      </div>
                    </div>
                  </div>

                  {/* Block 3: Banking, Commercial Terms & Risk Audit */}
                  <div className="rounded-2xl border border-neutral-200/80 bg-[#F8FAFC] p-4 space-y-2">
                    <div className="flex items-center gap-1.5 font-bold text-[#0F172A]">
                      <Landmark className="h-4 w-4 text-[#0E4F7E]" />
                      <span>{t('opsExtra.admin.kycPanel.blocks.bankTitle')}</span>
                    </div>
                    <div className="space-y-1 text-neutral-700">
                      <div>
                        <span className="text-neutral-500">{t('opsExtra.admin.kycPanel.fields.settlementBank')}</span>{' '}
                        <strong>{item.bankCode}</strong> •{' '}
                        <code>{item.maskedBankAccountNumber}</code>
                      </div>
                      <div>
                        <span className="text-neutral-500">{t('opsExtra.admin.kycPanel.fields.accountHolder')}</span>{' '}
                        <strong className="text-[#0F172A]">{item.bankAccountHolder}</strong>
                      </div>
                      <div>
                        <span className="text-neutral-500">{t('opsExtra.admin.kycPanel.fields.commercialTerms')}</span>{' '}
                        {t('opsExtra.admin.kycPanel.fields.proposedDeposit')}{' '}
                        <strong>{item.proposedDepositPercent}%</strong> •{' '}
                        {t('opsExtra.admin.kycPanel.fields.platformCommission')}{' '}
                        <strong className="text-[#0F766E]">{item.acceptedCommissionRate}%</strong>
                      </div>
                      <div>
                        <span className="text-neutral-500">{t('opsExtra.admin.kycPanel.fields.submittedDocs')}</span>{' '}
                        <span className="font-semibold text-[#0E4F7E]">
                          {[
                            item.cccdFrontStorageKey && t('opsExtra.admin.kycPanel.docs.cccdFrontShort'),
                            item.cccdBackStorageKey && t('opsExtra.admin.kycPanel.docs.cccdBackShort'),
                            item.businessDocStorageKey && t('opsExtra.admin.kycPanel.docs.businessLicenseShort'),
                            item.courtPhotoStorageKey && t('opsExtra.admin.kycPanel.docs.courtPhotoShort'),
                          ]
                            .filter(Boolean)
                            .join(' • ') || (isVi ? 'Chưa có khóa chứng từ lưu trữ' : 'No document storage keys recorded')}
                        </span>
                      </div>
                      <div className="pt-1 border-t border-neutral-200/70 text-[11px] text-neutral-500">
                        {t('opsExtra.admin.kycPanel.fields.riskFlags')}{' '}
                        <strong>{item.internalRiskFlags || 'CLEAN'}</strong> •{' '}
                        {item.validationSummary}
                      </div>
                    </div>
                  </div>
                </div>

                {/* Review Action Bar OR Review Decision Audit Footer */}
                <div className="border-t border-neutral-100 px-6 py-4 bg-white">
                  {isAdmin && item.status === 'PENDING_REVIEW' ? (
                    <div className="space-y-2">
                      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                        <input
                          type="text"
                          value={noteVal}
                          onChange={(e) => {
                            setNoteById((prev) => ({ ...prev, [item.id]: e.target.value }));
                            if (rejectErrorById[item.id]) {
                              setRejectErrorById((prev) => ({ ...prev, [item.id]: '' }));
                            }
                          }}
                          placeholder={t('opsExtra.admin.kycPanel.actions.notePlaceholder')}
                          className="min-h-10 flex-1 rounded-xl border border-neutral-200 bg-[#F8FAFC] px-3.5 py-2 text-xs text-[#0F172A] focus:border-[#0E4F7E] focus:outline-none"
                        />
                        <div className="flex flex-wrap items-center gap-2 shrink-0">
                          <ActionButton
                            variant="ink"
                            size="sm"
                            disabled={reviewingId === item.id}
                            onClick={() => void submitDecision(item.id, 'APPROVED')}
                          >
                            {reviewingId === item.id
                              ? t('opsExtra.admin.kycPanel.actions.processing')
                              : t('opsExtra.admin.kycPanel.actions.approveOpenTenant')}
                          </ActionButton>
                          <ActionButton
                            variant="outline"
                            size="sm"
                            disabled={reviewingId === item.id}
                            onClick={() => void submitDecision(item.id, 'REJECTED')}
                          >
                            {t('opsExtra.admin.kycPanel.actions.reject')}
                          </ActionButton>
                        </div>
                      </div>
                      {rejectErrorById[item.id] && (
                        <p role="alert" className="text-[11px] font-semibold text-rose-700">
                          {rejectErrorById[item.id]}
                        </p>
                      )}
                    </div>
                  ) : (
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-neutral-600">
                      <span>
                        <strong>{t('opsExtra.admin.kycPanel.auditFooter.conclusion')}</strong>{' '}
                        {item.reviewNote || t('opsExtra.admin.kycPanel.auditFooter.defaultProcessed')}
                      </span>
                      <div className="flex flex-wrap items-center gap-3 text-[11px]">
                        {item.provisionedTenantId && (
                          <span className="rounded-lg bg-[#E6F1F8] px-2.5 py-0.5 font-mono font-semibold text-[#0E4F7E]">
                            Tenant ID: {item.provisionedTenantId}
                          </span>
                        )}
                        {item.reviewedAt && (
                          <span>
                            {t('opsExtra.admin.kycPanel.auditFooter.reviewedAt', {
                              date: formatDateTimeLabel(item.reviewedAt, locale),
                            })}
                          </span>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      <PaginationBar
        page={kycQuery.page}
        size={kycQuery.size}
        totalElements={kycQuery.totalElements}
        totalPages={kycQuery.totalPages}
        itemCount={filteredQueue.length}
        hasNext={kycQuery.hasNext}
        hasPrevious={kycQuery.hasPrevious}
        loading={kycQuery.isFetching}
        error={kycQuery.errorMessage}
        onRetry={() => {
          kycQuery.refresh();
          setCountsRevision((v) => v + 1);
        }}
        onPageChange={kycQuery.setPage}
        onSizeChange={kycQuery.setSize}
        itemLabel={isVi ? 'hồ sơ' : 'applications'}
      />

      {/* =================================================================== */}
      {/* FULL PARTNER KYC AUDIT MODAL                                        */}
      {/* =================================================================== */}
      <AnimatePresence>
        {selectedApp && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 p-4 backdrop-blur-xs"
            onClick={() => {
              if (reviewingId !== selectedApp.id) setSelectedApp(null);
            }}
          >
            <motion.div
              role="dialog"
              aria-modal="true"
              aria-labelledby="kyc-audit-modal-title"
              onClick={(e) => e.stopPropagation()}
              initial={{ opacity: 0, scale: 0.96, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 10 }}
              transition={{ duration: 0.22, ease: EXPO_EASE }}
              className="w-full max-w-3xl max-h-[88vh] overflow-y-auto rounded-[28px] border border-neutral-200 bg-white shadow-2xl"
            >
              <div className="sticky top-0 z-10 flex items-center justify-between border-b border-neutral-100 bg-white/95 px-6 py-4 backdrop-blur-sm">
                <div>
                  <span className="text-[11px] font-bold uppercase tracking-wider text-[#0E4F7E]">
                    {t('opsExtra.admin.kycPanel.modal.eyebrow', { code: selectedApp.referenceCode })}
                  </span>
                  <h4 id="kyc-audit-modal-title" className="text-lg font-bold text-[#0F172A]">{selectedApp.venueName}</h4>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedApp(null)}
                  className="rounded-full p-2 text-neutral-400 hover:bg-neutral-100 hover:text-neutral-700 cursor-pointer"
                  aria-label={t('opsExtra.admin.kycPanel.modal.closeAria')}
                >
                  <X className="h-5 w-5" />
                </button>
              </div>

              <div className="p-6 space-y-5 text-xs">
                {/* 7-Point Legal Checklist */}
                <div className="rounded-2xl border border-[#0E4F7E]/20 bg-[#F4F8FB] p-4 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="inline-flex items-center gap-1.5 font-bold text-[#0E4F7E]">
                      <FileCheck2 className="h-4 w-4" />
                      {t('opsExtra.admin.kycPanel.modal.checklistTitle')}
                    </span>
                    <span className="rounded-full bg-white px-2.5 py-0.5 text-[11px] font-bold text-[#0F172A]">
                      Risk Score: {selectedApp.riskScore}/100
                    </span>
                  </div>

                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    {renderChecklist(selectedApp).map((chk) => (
                      <div
                        key={chk.label}
                        className="flex items-start gap-2 rounded-xl bg-white p-2.5 border border-neutral-200/70"
                      >
                        {chk.ok ? (
                          <CheckCircle2 className="h-4 w-4 shrink-0 text-[#0F766E] mt-0.5" />
                        ) : (
                          <ShieldAlert className="h-4 w-4 shrink-0 text-amber-600 mt-0.5" />
                        )}
                        <div className="min-w-0">
                          <div className="font-bold text-[#0F172A]">{chk.label}</div>
                          <div className="text-[11px] text-neutral-500 break-words">
                            {chk.detail}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Detailed Full Fields Matrix */}
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div className="rounded-2xl border border-neutral-200/80 p-4 space-y-1.5">
                    <div className="font-bold text-[#0F172A] flex items-center gap-1.5 pb-1 border-b border-neutral-100">
                      <Building2 className="h-4 w-4 text-[#0E4F7E]" />
                      {t('opsExtra.admin.kycPanel.modal.identitySectionTitle')}
                    </div>
                    <p>{t('opsExtra.admin.kycPanel.fields.legalEntity')} <strong>{selectedApp.legalEntityName}</strong></p>
                    <p>{t('opsExtra.admin.kycPanel.fields.businessType')} {resolveBusinessTypeLabel(selectedApp.businessType)}</p>
                    <p>{t('opsExtra.admin.kycPanel.modal.representative')} <strong>{selectedApp.representativeFullName}</strong></p>
                    <p>
                      {t('opsExtra.admin.kycPanel.modal.dobGender', {
                        dob: formatDateLabel(selectedApp.representativeDob, locale),
                        gender:
                          selectedApp.representativeGender === 'FEMALE'
                            ? t('opsExtra.admin.kycPanel.modal.genderFemale')
                            : selectedApp.representativeGender === 'MALE'
                              ? t('opsExtra.admin.kycPanel.modal.genderMale')
                              : '—',
                      })}
                    </p>
                    <p>
                      {t('opsExtra.admin.kycPanel.modal.idNumber')} <code>{selectedApp.maskedCccdNumber}</code> •{' '}
                      {t('opsExtra.admin.kycPanel.fields.issuedLabel')} {formatDateLabel(selectedApp.cccdIssueDate, locale)}
                    </p>
                    <p>
                      {t('opsExtra.admin.kycPanel.modal.idIssuePlace')}{' '}
                      {selectedApp.cccdIssuePlace || t('opsExtra.admin.kycPanel.modal.defaultIdIssuePlace')}
                    </p>
                    <p>
                      {t('opsExtra.admin.kycPanel.modal.contactPhone')}{' '}
                      <strong>{selectedApp.contactPhone || t('opsExtra.admin.kycPanel.modal.otpVerifiedPhone')}</strong>
                    </p>
                    <p>{t('opsExtra.admin.kycPanel.modal.partnerEmail')} <strong>{selectedApp.contactEmail || '—'}</strong></p>
                    <p>{t('opsExtra.admin.kycPanel.modal.taxCode')} <strong>{selectedApp.taxCode}</strong></p>
                    <p>
                      {t('opsExtra.admin.kycPanel.modal.businessLicense')} <strong>{selectedApp.businessLicenseNumber}</strong> •{' '}
                      {t('opsExtra.admin.kycPanel.fields.issuedLabel')} {formatDateLabel(selectedApp.businessLicenseIssuedDate, locale)}
                    </p>
                  </div>

                  <div className="rounded-2xl border border-neutral-200/80 p-4 space-y-1.5">
                    <div className="font-bold text-[#0F172A] flex items-center gap-1.5 pb-1 border-b border-neutral-100">
                      <Landmark className="h-4 w-4 text-[#0F766E]" />
                      {t('opsExtra.admin.kycPanel.modal.venueBankSectionTitle')}
                    </div>
                    <p>
                      {t('opsExtra.admin.kycPanel.modal.venueCluster')} <strong>{selectedApp.venueName}</strong> (
                      {t('opsExtra.admin.kycPanel.modal.courtsParen', { count: selectedApp.totalCourts })})
                    </p>
                    <p>{t('opsExtra.admin.kycPanel.modal.address')} {selectedApp.venueAddress}, {selectedApp.district}, {selectedApp.city}</p>
                    <p>{t('opsExtra.admin.kycPanel.modal.sports')} <strong>{selectedApp.sportCodes}</strong></p>
                    <p>{t('opsExtra.admin.kycPanel.modal.propertyRight')} {resolvePropertyTypeLabel(selectedApp.propertyRightType)}</p>
                    <p>{t('opsExtra.admin.kycPanel.modal.propertyDoc')} <strong>{selectedApp.propertyDocumentNumber}</strong></p>
                    <p>
                      {t('opsExtra.admin.kycPanel.modal.leaseExpiry')}{' '}
                      {selectedApp.propertyExpiryDate
                        ? formatDateLabel(selectedApp.propertyExpiryDate, locale)
                        : t('opsExtra.admin.kycPanel.modal.indefiniteOwner')}
                    </p>
                    <p>{t('opsExtra.admin.kycPanel.modal.pcccNumber')} <strong>{selectedApp.pcccCertificateNumber}</strong></p>
                    <p>{t('opsExtra.admin.kycPanel.fields.settlementBank')} <strong>{selectedApp.bankCode}</strong> • <code>{selectedApp.maskedBankAccountNumber}</code></p>
                    <p>{t('opsExtra.admin.kycPanel.modal.bankHolder')} <strong>{selectedApp.bankAccountHolder}</strong></p>
                    <p>
                      {t('opsExtra.admin.kycPanel.modal.depositCommissionRates', {
                        deposit: selectedApp.proposedDepositPercent,
                        commission: selectedApp.acceptedCommissionRate,
                      })}
                    </p>
                  </div>
                </div>

                {/* Uploaded File Keys Verification Strip */}
                <div className="rounded-2xl border border-neutral-200/80 bg-[#F8FAFC] p-4 space-y-2">
                  <div className="font-bold text-[#0F172A]">{t('opsExtra.admin.kycPanel.modal.sealedDocsTitle')}</div>
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 text-[11px]">
                    {[
                      { label: t('opsExtra.admin.kycPanel.docs.cccdFrontFull'), key: selectedApp.cccdFrontStorageKey },
                      { label: t('opsExtra.admin.kycPanel.docs.cccdBackFull'), key: selectedApp.cccdBackStorageKey },
                      { label: t('opsExtra.admin.kycPanel.docs.businessLicenseFull'), key: selectedApp.businessDocStorageKey },
                      { label: t('opsExtra.admin.kycPanel.docs.courtPhotoFull'), key: selectedApp.courtPhotoStorageKey },
                    ].map((doc) => (
                      <div
                        key={doc.label}
                        className="rounded-xl border border-neutral-200/80 bg-white px-3 py-2"
                      >
                        <div className="font-bold text-[#0E4F7E]">{doc.label}</div>
                        <div className={`mt-0.5 truncate ${doc.key ? 'text-neutral-500' : 'text-amber-700 font-semibold'}`}>
                          {doc.key || (isVi ? 'Chưa có khóa tệp' : 'No file key recorded')}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                {isAdmin && selectedApp.status === 'PENDING_REVIEW' && (
                  <div className="space-y-2 border-t border-neutral-100 pt-4">
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                      <input
                        type="text"
                        value={noteById[selectedApp.id] ?? ''}
                        onChange={(e) => {
                          setNoteById((prev) => ({
                            ...prev,
                            [selectedApp.id]: e.target.value,
                          }));
                          if (rejectErrorById[selectedApp.id]) {
                            setRejectErrorById((prev) => ({ ...prev, [selectedApp.id]: '' }));
                          }
                        }}
                        placeholder={t('opsExtra.admin.kycPanel.modal.superAdminNotePlaceholder')}
                        className="min-h-10 flex-1 rounded-xl border border-neutral-200 bg-[#F8FAFC] px-3.5 py-2.5 text-xs text-[#0F172A]"
                      />
                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <ActionButton
                          variant="ink"
                          size="sm"
                          disabled={reviewingId === selectedApp.id}
                          onClick={() => void submitDecision(selectedApp.id, 'APPROVED', true)}
                        >
                          <CheckCircle2 className="h-3.5 w-3.5 mr-1 inline" />
                          {t('opsExtra.admin.kycPanel.modal.approveOpenTenant')}
                        </ActionButton>
                        <button
                          type="button"
                          disabled={reviewingId === selectedApp.id}
                          onClick={() => void submitDecision(selectedApp.id, 'REJECTED', true)}
                          className="inline-flex min-h-10 items-center gap-1 rounded-full border border-rose-200 bg-rose-50 px-4 py-2 text-xs font-bold text-rose-700 hover:bg-rose-100 transition cursor-pointer disabled:opacity-50"
                        >
                          <XCircle className="h-3.5 w-3.5" />
                          {t('opsExtra.admin.kycPanel.actions.reject')}
                        </button>
                      </div>
                    </div>
                    {rejectErrorById[selectedApp.id] && (
                      <p role="alert" className="text-[11px] font-semibold text-rose-700">
                        {rejectErrorById[selectedApp.id]}
                      </p>
                    )}
                  </div>
                )}
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
};

