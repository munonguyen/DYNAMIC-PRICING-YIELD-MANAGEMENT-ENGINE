import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AnimatePresence, motion } from 'framer-motion';
import {
  AlertTriangle,
  Building2,
  CheckCircle2,
  Clock3,
  Landmark,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import { marketplaceApi } from '@shared/api/marketplaceApi';
import type { CheckoutProvider, PartnerEscrowWallet } from '@shared/types/marketplace';
import { ActionButton } from '@shared/components/ui/FairwayControls';
import { PaymentMethodLogo } from '@shared/components/ui/PaymentMethodLogo';
import { EXPO_EASE } from '@shared/components/ui/motionPrimitives';
import { describeSystemError } from '@shared/utils/systemMessages';

interface LessorBankKycPanelProps {
  tenantId: string;
  wallet: PartnerEscrowWallet | null;
  fallbackProviderName: string;
  onRefreshWallet: () => Promise<void> | void;
  onFlashToast: (msg: string) => void;
}

const VIETNAMESE_BANKS = [
  { code: 'VCB', name: 'Vietcombank' },
  { code: 'TCB', name: 'Techcombank' },
  { code: 'MB', name: 'MB Bank' },
  { code: 'BIDV', name: 'BIDV' },
  { code: 'CTG', name: 'VietinBank' },
  { code: 'ACB', name: 'ACB' },
  { code: 'VPB', name: 'VPBank' },
  { code: 'TPB', name: 'TPBank' },
  { code: 'VIB', name: 'VIB' },
  { code: 'STB', name: 'Sacombank' },
];

const PAYMENT_PROVIDER_OPTIONS: { code: CheckoutProvider; labelKey: string; descKey: string }[] = [
  { code: 'PAYOS', labelKey: 'lessorExtra.bankKyc.providers.payosLabel', descKey: 'lessorExtra.bankKyc.providers.payosDesc' },
];

export const LessorBankKycPanel: React.FC<LessorBankKycPanelProps> = ({
  tenantId,
  wallet,
  fallbackProviderName,
  onRefreshWallet,
  onFlashToast,
}) => {
  const { t } = useTranslation();
  const [formOpen, setFormOpen] = useState(false);
  const [bankCode, setBankCode] = useState(wallet?.bankCode || 'VCB');
  const [bankAccountNumber, setBankAccountNumber] = useState(wallet?.bankAccountNumberRaw || '');
  const [bankAccountHolder, setBankAccountHolder] = useState(wallet?.bankAccountHolder || '');
  const [branchName, setBranchName] = useState('');
  const [representativeCccd, setRepresentativeCccd] = useState('');
  const [representativeName, setRepresentativeName] = useState('');
  const [taxCode, setTaxCode] = useState(wallet?.taxCode && wallet.taxCode !== '—' ? wallet.taxCode : '');
  const [proofNote, setProofNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [savingProviders, setSavingProviders] = useState(false);
  const [selectedProviders, setSelectedProviders] = useState<CheckoutProvider[]>(
    wallet?.acceptedPaymentProviders?.length
      ? wallet.acceptedPaymentProviders
      : ['PAYOS']
  );
  const [error, setError] = useState<string | null>(null);

  React.useEffect(() => {
    if (wallet?.acceptedPaymentProviders?.length) {
      setSelectedProviders(wallet.acceptedPaymentProviders);
    }
  }, [wallet?.acceptedPaymentProviders]);

  const bankRequests = wallet?.bankKycRequests ?? [];
  const hasPending = bankRequests.some((r) => r.status === 'PENDING_KYC_VERIFY');
  const bankVerified = Boolean(wallet?.bankVerified);

  const handleToggleProvider = (code: CheckoutProvider) => {
    setSelectedProviders((prev) => {
      if (prev.includes(code)) {
        if (prev.length <= 1) {
          onFlashToast(t('lessorExtra.bankKyc.minOneProvider'));
          return prev;
        }
        return prev.filter((item) => item !== code);
      }
      return [...prev, code];
    });
  };

  const handleSaveProviders = async () => {
    setSavingProviders(true);
    try {
      await marketplaceApi.updateVenue(tenantId, { acceptedPaymentProviders: selectedProviders });
      onFlashToast(t('lessorExtra.bankKyc.saveProvidersSuccess'));
      await onRefreshWallet();
    } catch (err) {
      onFlashToast(describeSystemError(err, t('lessorExtra.bankKyc.saveProvidersError')).message);
    } finally {
      setSavingProviders(false);
    }
  };

  const handleSubmitBankKyc = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const bankMeta = VIETNAMESE_BANKS.find((b) => b.code === bankCode);
      await marketplaceApi.submitTenantBankKycRequest(tenantId, {
        bankCode,
        bankName: bankMeta?.name ?? bankCode,
        bankAccountNumber: bankAccountNumber.trim(),
        bankAccountHolder: bankAccountHolder.trim(),
        branchName: branchName.trim() || undefined,
        representativeCccd: representativeCccd.trim(),
        representativeName: representativeName.trim(),
        taxCode: taxCode.trim() || undefined,
        proofNote: proofNote.trim() || undefined,
      });
      setFormOpen(false);
      setProofNote('');
      onFlashToast(t('lessorExtra.bankKyc.submitKycSuccess'));
      await onRefreshWallet();
    } catch (err) {
      setError(describeSystemError(err, t('lessorExtra.bankKyc.submitKycError')).message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="rounded-[26px] border border-neutral-200/90 bg-white p-6 shadow-xs space-y-5">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[#E7F7D4] px-3 py-1 text-[11px] font-bold text-[#16422C]">
              <Landmark className="h-3.5 w-3.5" />
              {t('lessorExtra.bankKyc.badge')}
            </span>
            {bankVerified ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-3 py-1 text-[11px] font-bold text-emerald-800">
                <ShieldCheck className="h-3.5 w-3.5" />
                {t('lessorExtra.bankKyc.verifiedBadge')}
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-3 py-1 text-[11px] font-bold text-amber-900">
                <AlertTriangle className="h-3.5 w-3.5" />
                {t('lessorExtra.bankKyc.unverifiedBadge')}
              </span>
            )}
          </div>
          <h3 className="text-base sm:text-lg font-bold text-[#0F172A]">
            {t('lessorExtra.bankKyc.heading', { name: wallet?.tenantName || fallbackProviderName })}
          </h3>
          <p className="max-w-2xl text-xs text-neutral-500 leading-relaxed">
            {t('lessorExtra.bankKyc.description')}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-[#16422C]/25 bg-[#F4F8F4] px-3.5 py-2 text-xs font-bold text-[#16422C]">
            <ShieldCheck className="h-3.5 w-3.5" />
            {t('lessorExtra.bankKyc.escrowPill')}
          </span>

          <ActionButton
            variant="outline"
            size="sm"
            disabled={hasPending}
            onClick={() => {
              setBankCode(wallet?.bankCode && wallet.bankCode !== 'NAPAS' ? wallet.bankCode : 'VCB');
              setBankAccountNumber(wallet?.bankAccountNumberRaw ?? '');
              setBankAccountHolder(wallet?.bankAccountHolder ?? '');
              setFormOpen((v) => !v);
            }}
          >
            {hasPending
              ? t('lessorExtra.bankKyc.pendingBtn')
              : formOpen
                ? t('lessorExtra.bankKyc.closeFormBtn')
                : t('lessorExtra.bankKyc.openFormBtn')}
          </ActionButton>
        </div>
      </div>

      {/* Active Verified Bank Card */}
      <div className="grid grid-cols-1 gap-3 rounded-2xl border border-[#16422C]/15 bg-[#F7FAF7] p-4 sm:grid-cols-3 text-xs">
        <div>
          <span className="text-neutral-500">{t('lessorExtra.bankKyc.bankNameLabel')}</span>
          <div className="mt-0.5 text-sm font-bold text-[#0F172A]">
            {wallet?.bankName || wallet?.bankCode || '—'} ({wallet?.bankCode || 'NAPAS'})
          </div>
        </div>
        <div>
          <span className="text-neutral-500">{t('lessorExtra.bankKyc.activeAccountLabel')}</span>
          <div className="mt-0.5 font-mono text-sm font-bold text-[#16422C]">
            {wallet?.bankAccountNumberRaw || wallet?.maskedBankAccountNumber || t('lessorExtra.bankKyc.notConfigured')}
          </div>
        </div>
        <div>
          <span className="text-neutral-500">{t('lessorExtra.bankKyc.accountHolderCardLabel')}</span>
          <div className="mt-0.5 text-sm font-bold text-[#0F172A]">
            {wallet?.bankAccountHolder || '—'}
          </div>
        </div>
      </div>

      {/* Venue Online Payment Gateway Selection (Escrow) */}
      <div className="rounded-2xl border border-neutral-200/80 bg-[#F8FAFC] p-4 space-y-3 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="font-bold text-[#0F172A]">
              {t('lessorExtra.bankKyc.gatewaysTitle')}
            </div>
            <p className="mt-0.5 text-[11px] text-neutral-500">
              {t('lessorExtra.bankKyc.gatewaysSubtitle')}
            </p>
          </div>
          <ActionButton
            type="button"
            variant="forest"
            size="sm"
            disabled={savingProviders}
            onClick={() => void handleSaveProviders()}
          >
            {savingProviders ? t('lessorExtra.bankKyc.savingProviders') : t('lessorExtra.bankKyc.saveProviders')}
          </ActionButton>
        </div>

        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
          {PAYMENT_PROVIDER_OPTIONS.map((opt) => {
            const active = selectedProviders.includes(opt.code);
            return (
              <button
                key={opt.code}
                type="button"
                aria-pressed={active}
                onClick={() => handleToggleProvider(opt.code)}
                className={`flex items-start gap-2.5 rounded-xl border p-3 text-left transition cursor-pointer ${
                  active
                    ? 'border-[#16422C] bg-[#F4F8F4] ring-1 ring-[#16422C]/25'
                    : 'border-neutral-200 bg-white opacity-70 hover:opacity-100'
                }`}
              >
                <PaymentMethodLogo code={opt.code} size={30} />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-1 font-bold text-[#0F172A]">
                    <span>{t(opt.labelKey)}</span>
                    <span className={`text-[10px] font-bold ${active ? 'text-[#16422C]' : 'text-neutral-400'}`}>
                      {active ? t('lessorExtra.bankKyc.providerEnabled') : t('lessorExtra.bankKyc.providerDisabled')}
                    </span>
                  </div>
                  <div className="mt-0.5 text-[11px] text-neutral-500">{t(opt.descKey)}</div>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Interactive Bank KYC Setting Form */}
      <AnimatePresence>
        {formOpen && !hasPending && (
          <motion.form
            onSubmit={handleSubmitBankKyc}
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            transition={{ duration: 0.24, ease: EXPO_EASE }}
            className="overflow-hidden rounded-2xl border border-[#16422C]/25 bg-[#F4F8F4]/70 p-5 space-y-4"
          >
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#16422C]">
              <Building2 className="h-4 w-4" />
              {t('lessorExtra.bankKyc.formHeading')}
            </div>

            {error && (
              <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-semibold text-rose-800">
                {error}
              </div>
            )}

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 text-xs">
              <label className="block">
                <span className="font-semibold text-neutral-700">{t('lessorExtra.bankKyc.bankSelectLabel')}</span>
                <select
                  value={bankCode}
                  onChange={(e) => setBankCode(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-neutral-300 bg-white px-3 py-2 font-semibold"
                >
                  {VIETNAMESE_BANKS.map((b) => (
                    <option key={b.code} value={b.code}>
                      {b.code} — {b.name}
                    </option>
                  ))}
                </select>
              </label>

              <label className="block">
                <span className="font-semibold text-neutral-700">{t('lessorExtra.bankKyc.accountNumberLabel')}</span>
                <input
                  type="text"
                  required
                  value={bankAccountNumber}
                  onChange={(e) => setBankAccountNumber(e.target.value.replace(/\D/g, ''))}
                  placeholder={t('lessorExtra.bankKyc.accountNumberPlaceholder')}
                  className="mt-1 w-full rounded-xl border border-neutral-300 bg-white px-3 py-2 font-mono font-bold"
                />
              </label>

              <label className="block">
                <span className="font-semibold text-neutral-700">{t('lessorExtra.bankKyc.accountHolderLabel')}</span>
                <input
                  type="text"
                  required
                  value={bankAccountHolder}
                  onChange={(e) => setBankAccountHolder(e.target.value)}
                  placeholder={t('lessorExtra.bankKyc.accountHolderPlaceholder')}
                  className="mt-1 w-full rounded-xl border border-neutral-300 bg-white px-3 py-2 font-semibold uppercase"
                />
              </label>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-4 text-xs">
              <label className="block">
                <span className="font-semibold text-neutral-700">{t('lessorExtra.bankKyc.cccdLabel')}</span>
                <input
                  type="text"
                  required
                  maxLength={12}
                  value={representativeCccd}
                  onChange={(e) => setRepresentativeCccd(e.target.value.replace(/\D/g, ''))}
                  placeholder="001092004567"
                  className="mt-1 w-full rounded-xl border border-neutral-300 bg-white px-3 py-2 font-mono"
                />
              </label>

              <label className="block">
                <span className="font-semibold text-neutral-700">{t('lessorExtra.bankKyc.representativeNameLabel')}</span>
                <input
                  type="text"
                  required
                  value={representativeName}
                  onChange={(e) => setRepresentativeName(e.target.value)}
                  placeholder={t('lessorExtra.bankKyc.representativeNamePlaceholder')}
                  className="mt-1 w-full rounded-xl border border-neutral-300 bg-white px-3 py-2"
                />
              </label>

              <label className="block">
                <span className="font-semibold text-neutral-700">{t('lessorExtra.bankKyc.taxCodeLabel')}</span>
                <input
                  type="text"
                  value={taxCode}
                  onChange={(e) => setTaxCode(e.target.value)}
                  placeholder="0109887765"
                  className="mt-1 w-full rounded-xl border border-neutral-300 bg-white px-3 py-2 font-mono"
                />
              </label>

              <label className="block">
                <span className="font-semibold text-neutral-700">{t('lessorExtra.bankKyc.branchLabel')}</span>
                <input
                  type="text"
                  value={branchName}
                  onChange={(e) => setBranchName(e.target.value)}
                  placeholder={t('lessorExtra.bankKyc.branchPlaceholder')}
                  className="mt-1 w-full rounded-xl border border-neutral-300 bg-white px-3 py-2"
                />
              </label>
            </div>

            <label className="block text-xs">
              <span className="font-semibold text-neutral-700">{t('lessorExtra.bankKyc.proofNoteLabel')}</span>
              <input
                type="text"
                value={proofNote}
                onChange={(e) => setProofNote(e.target.value)}
                placeholder={t('lessorExtra.bankKyc.proofNotePlaceholder')}
                className="mt-1 w-full rounded-xl border border-neutral-300 bg-white px-3 py-2"
              />
            </label>

            <div className="flex justify-end gap-2">
              <ActionButton type="button" variant="outline" size="sm" onClick={() => setFormOpen(false)}>
                {t('lessorExtra.bankKyc.cancel')}
              </ActionButton>
              <ActionButton type="submit" variant="forest" size="sm" disabled={submitting}>
                {submitting ? t('lessorExtra.bankKyc.submitting') : t('lessorExtra.bankKyc.submit')}
              </ActionButton>
            </div>
          </motion.form>
        )}
      </AnimatePresence>

      {/* Request History */}
      {bankRequests.length > 0 && (
        <div className="space-y-2">
          <div className="text-xs font-bold uppercase tracking-wider text-neutral-500">
            {t('lessorExtra.bankKyc.historyHeading', { count: bankRequests.length })}
          </div>
          <div className="space-y-2 text-xs">
            {bankRequests.slice(0, 5).map((req) => (
              <div
                key={req.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-neutral-200/80 bg-[#F8FAFC] px-4 py-3"
              >
                <div className="space-y-0.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono font-bold text-[#0F172A]">{req.requestCode}</span>
                    <span className="font-bold text-[#16422C]">
                      {req.bankCode} · {req.bankAccountNumber} ({req.bankAccountHolder})
                    </span>
                    <span className="rounded-full bg-white border border-neutral-200 px-2 py-0.5 text-[10px] font-bold text-neutral-700">
                      {t('lessorExtra.bankKyc.matchScore', { score: req.holderMatchScore })}
                    </span>
                  </div>
                  <div className="text-[11px] text-neutral-500">
                    {t('lessorExtra.bankKyc.repCccdMeta', { cccd: req.maskedRepresentativeCccd, name: req.representativeName })}
                    {req.reviewNote ? ` · ${t('lessorExtra.bankKyc.modReviewNote', { note: req.reviewNote })}` : ''}
                  </div>
                </div>
                <span
                  className={`inline-flex items-center gap-1 rounded-full px-3 py-1 text-[11px] font-bold ${
                    req.status === 'APPROVED'
                      ? 'bg-emerald-100 text-emerald-800'
                      : req.status === 'REJECTED'
                        ? 'bg-rose-100 text-rose-800'
                        : 'bg-amber-100 text-amber-800'
                  }`}
                >
                  {req.status === 'APPROVED' ? (
                    <CheckCircle2 className="h-3.5 w-3.5" />
                  ) : req.status === 'REJECTED' ? (
                    <XCircle className="h-3.5 w-3.5" />
                  ) : (
                    <Clock3 className="h-3.5 w-3.5" />
                  )}
                  {req.status === 'APPROVED'
                    ? t('lessorExtra.bankKyc.statusApproved')
                    : req.status === 'REJECTED'
                      ? t('lessorExtra.bankKyc.statusRejected')
                      : t('lessorExtra.bankKyc.statusPending')}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};

