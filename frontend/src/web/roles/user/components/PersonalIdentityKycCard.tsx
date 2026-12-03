import React, { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { CheckCircle2, Clock3, ShieldCheck, UserCheck, XCircle } from 'lucide-react';
import { marketplaceApi } from '@shared/api/marketplaceApi';
import type { PersonalIdentityKycItem } from '@shared/types/marketplace';
import { ActionButton } from '@shared/components/ui/FairwayControls';
import { describeSystemError } from '@shared/utils/systemMessages';

export const PersonalIdentityKycCard: React.FC<{ defaultFullName?: string }> = ({
  defaultFullName = '',
}) => {
  const { t } = useTranslation();
  const [submissions, setSubmissions] = useState<PersonalIdentityKycItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [formOpen, setFormOpen] = useState(false);
  const [fullName, setFullName] = useState(defaultFullName);
  const [cccdNumber, setCccdNumber] = useState('');
  const [dateOfBirth, setDateOfBirth] = useState('');
  const [gender, setGender] = useState('MALE');
  const [permanentAddress, setPermanentAddress] = useState('');
  const [verificationNote, setVerificationNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async (signal?: AbortSignal) => {
    setLoading(true);
    try {
      const list = await marketplaceApi.listMyIdentityKyc(signal);
      if (!signal?.aborted) setSubmissions(list);
    } catch {
      // ignore initial error
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, []);

  useEffect(() => {
    const c = new AbortController();
    void load(c.signal);
    return () => c.abort();
  }, [load]);

  const latest = submissions[0] ?? null;
  const isVerified = submissions.some((s) => s.status === 'VERIFIED');
  const hasPending = submissions.some((s) => s.status === 'PENDING_KYC_VERIFY');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setSubmitting(true);
    try {
      await marketplaceApi.submitPersonalIdentityKyc({
        fullName: (fullName || defaultFullName).trim(),
        cccdNumber: cccdNumber.trim(),
        dateOfBirth: dateOfBirth || null,
        gender,
        permanentAddress: permanentAddress.trim() || undefined,
        verificationNote: verificationNote.trim() || undefined,
      });
      setFormOpen(false);
      setCccdNumber('');
      setVerificationNote('');
      setNotice(t('userExtra.kyc.submitSuccess'));
      await load();
    } catch (err) {
      setError(describeSystemError(err, t('userExtra.kyc.submitError')).message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="lg:col-span-12 rounded-[28px] border border-neutral-200/90 bg-white p-6 sm:p-7 shadow-xs space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-violet-50 px-3 py-1 text-[11px] font-bold text-violet-900">
              <UserCheck className="h-3.5 w-3.5" />
              {t('userExtra.kyc.badgeTitle')}
            </span>
            {isVerified ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 border border-emerald-200 px-3 py-1 text-[11px] font-bold text-emerald-700">
                <ShieldCheck className="h-3.5 w-3.5" /> {t('userExtra.kyc.statusVerified')}
              </span>
            ) : hasPending ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 border border-amber-200 px-3 py-1 text-[11px] font-bold text-amber-800">
                <Clock3 className="h-3.5 w-3.5" /> {t('userExtra.kyc.statusPending')}
              </span>
            ) : (
              <span className="rounded-full bg-neutral-100 px-3 py-1 text-[11px] font-semibold text-neutral-600">
                {t('userExtra.kyc.statusUnverified')}
              </span>
            )}
          </div>
          <p className="mt-1.5 text-xs text-neutral-600">
            {t('userExtra.kyc.description')}
          </p>
        </div>

        {!isVerified && !hasPending && (
          <ActionButton
            variant="forest"
            size="sm"
            onClick={() => {
              if (!fullName && defaultFullName) setFullName(defaultFullName);
              setFormOpen((v) => !v);
            }}
          >
            {formOpen ? t('common.close') : t('userExtra.kyc.openFormBtn')}
          </ActionButton>
        )}
      </div>

      {notice && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-semibold text-emerald-900">
          {notice}
        </div>
      )}
      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs font-semibold text-rose-800">
          {error}
        </div>
      )}

      {formOpen && !isVerified && !hasPending && (
        <form onSubmit={handleSubmit} className="rounded-2xl border border-neutral-200 bg-[#F8FAF9] p-4 space-y-3 text-xs">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
            <label className="block">
              <span className="font-semibold text-neutral-700">{t('userExtra.kyc.fullNameLabel')}</span>
              <input
                type="text"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="mt-1 w-full rounded-xl border border-neutral-300 bg-white px-3 py-2"
              />
            </label>
            <label className="block">
              <span className="font-semibold text-neutral-700">{t('userExtra.kyc.cccdLabel')}</span>
              <input
                type="text"
                required
                maxLength={12}
                value={cccdNumber}
                onChange={(e) => setCccdNumber(e.target.value.replace(/\D/g, ''))}
                placeholder="001096012345"
                className="mt-1 w-full rounded-xl border border-neutral-300 bg-white px-3 py-2 font-mono"
              />
            </label>
            <label className="block">
              <span className="font-semibold text-neutral-700">{t('userExtra.kyc.dobLabel')}</span>
              <input
                type="date"
                value={dateOfBirth}
                onChange={(e) => setDateOfBirth(e.target.value)}
                className="mt-1 w-full rounded-xl border border-neutral-300 bg-white px-3 py-2"
              />
            </label>
            <label className="block">
              <span className="font-semibold text-neutral-700">{t('userExtra.kyc.genderLabel')}</span>
              <select
                value={gender}
                onChange={(e) => setGender(e.target.value)}
                className="mt-1 w-full rounded-xl border border-neutral-300 bg-white px-3 py-2"
              >
                <option value="MALE">{t('userExtra.kyc.genderMale')}</option>
                <option value="FEMALE">{t('userExtra.kyc.genderFemale')}</option>
              </select>
            </label>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <input
              type="text"
              value={permanentAddress}
              onChange={(e) => setPermanentAddress(e.target.value)}
              placeholder={t('userExtra.kyc.addressPlaceholder')}
              className="rounded-xl border border-neutral-300 bg-white px-3 py-2"
            />
            <input
              type="text"
              value={verificationNote}
              onChange={(e) => setVerificationNote(e.target.value)}
              placeholder={t('userExtra.kyc.notePlaceholder')}
              className="rounded-xl border border-neutral-300 bg-white px-3 py-2"
            />
          </div>
          <div className="flex justify-end gap-2">
            <ActionButton type="button" variant="outline" size="sm" onClick={() => setFormOpen(false)}>
              {t('userExtra.kyc.cancelBtn')}
            </ActionButton>
            <ActionButton type="submit" variant="forest" size="sm" disabled={submitting}>
              {submitting ? t('userExtra.kyc.submittingBtn') : t('userExtra.kyc.submitBtn')}
            </ActionButton>
          </div>
        </form>
      )}

      {!loading && latest && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-neutral-200/80 bg-[#F8FAFC] px-4 py-3 text-xs">
          <div>
            <span className="font-mono font-bold text-[#0F172A]">{latest.submissionCode}</span> ·{' '}
            <strong>{latest.fullName}</strong> ({latest.maskedCccdNumber})
            {latest.reviewNote && <div className="mt-0.5 text-[11px] text-neutral-500">{t('userExtra.kyc.modNotePrefix')} {latest.reviewNote}</div>}
          </div>
          <span
            className={`inline-flex items-center gap-1 rounded-full px-3 py-1 text-[11px] font-bold ${
              latest.status === 'VERIFIED'
                ? 'bg-emerald-100 text-emerald-800'
                : latest.status === 'REJECTED'
                  ? 'bg-rose-100 text-rose-800'
                  : 'bg-amber-100 text-amber-800'
            }`}
          >
            {latest.status === 'VERIFIED' ? (
              <CheckCircle2 className="h-3.5 w-3.5" />
            ) : latest.status === 'REJECTED' ? (
              <XCircle className="h-3.5 w-3.5" />
            ) : (
              <Clock3 className="h-3.5 w-3.5" />
            )}
            {latest.status}
          </span>
        </div>
      )}
    </div>
  );
};

