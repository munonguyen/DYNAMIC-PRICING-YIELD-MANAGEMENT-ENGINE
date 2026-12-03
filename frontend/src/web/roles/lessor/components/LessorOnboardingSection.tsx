import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { motion } from 'framer-motion';
import type {
  LessorApplicationPayload,
  LessorApplicationReceipt,
  LessorBusinessType,
  OtpChallengeResult,
  PropertyRightType,
  SportTypeItem,
} from '@shared/types/marketplace';
import { marketplaceApi } from '@shared/api/marketplaceApi';
import { validateLessorStep } from '@shared/utils/lessorLegalValidator';
import { ActionButton, PillSelect } from '@shared/components/ui/FairwayControls';
import { EXPO_EASE, ScrollReveal } from '@shared/components/ui/motionPrimitives';

interface LessorOnboardingSectionProps {
  sports: SportTypeItem[];
  onNavigateInternalLogin: () => void;
}

const DEFAULT_PAYLOAD: LessorApplicationPayload = {
  otpVerificationToken: '',
  businessType: 'HOUSEHOLD_BUSINESS',
  legalEntityName: '',
  representativeFullName: '',
  representativeDob: '',
  representativeGender: 'MALE',
  cccdNumber: '',
  cccdIssueDate: '',
  cccdIssuePlace: 'C\u1ee5c C\u1ea3nh s\u00e1t QLHC v\u1ec1 TTXH',
  contactPhone: '',
  contactEmail: '',
  taxCode: '',
  businessLicenseNumber: '',
  businessLicenseIssuedDate: '',
  venueName: '',
  venueAddress: '',
  city: 'H\u00e0 N\u1ed9i',
  district: '',
  sportCodes: ['PICKLEBALL'],
  totalCourts: 4,
  propertyRightType: 'LEASE_WITH_SUBLEASE',
  propertyDocumentNumber: '',
  propertyExpiryDate: '',
  pcccCertificateNumber: '',
  fireSafetyConfirmed: false,
  sportSafetyConfirmed: false,
  bankCode: 'VCB',
  bankAccountNumber: '',
  bankAccountHolder: '',
  proposedDepositPercent: 35,
  acceptedCommissionRate: 10,
  legalCommitmentsAccepted: false,
};

const BANK_OPTIONS = [
  { value: 'VCB', label: 'Vietcombank (VCB)' },
  { value: 'TCB', label: 'Techcombank (TCB)' },
  { value: 'MB', label: 'MB Bank' },
  { value: 'BIDV', label: 'BIDV' },
  { value: 'CTG', label: 'VietinBank (CTG)' },
  { value: 'ACB', label: 'ACB' },
  { value: 'VPB', label: 'VPBank' },
];

export const LessorOnboardingSection: React.FC<LessorOnboardingSectionProps> = ({
  sports,
  onNavigateInternalLogin,
}) => {
  const { t } = useTranslation();
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [form, setForm] = useState<LessorApplicationPayload>(DEFAULT_PAYLOAD);

  // OTP ownership verification state
  const [otpChallenge, setOtpChallenge] = useState<OtpChallengeResult | null>(null);
  const [otpInput, setOtpInput] = useState('');
  const [otpBusy, setOtpBusy] = useState(false);
  const [otpMessage, setOtpMessage] = useState<string | null>(null);

  // 4 distinct eKYC documents (hash-deduplicated on backend)
  const [cccdFront, setCccdFront] = useState<File | null>(null);
  const [cccdBack, setCccdBack] = useState<File | null>(null);
  const [businessDoc, setBusinessDoc] = useState<File | null>(null);
  const [courtPhoto, setCourtPhoto] = useState<File | null>(null);

  const [commitments, setCommitments] = useState<boolean[]>([false, false, false, false, false]);
  const [submitting, setSubmitting] = useState(false);
  const [stepError, setStepError] = useState<string | null>(null);
  const [submittedReceipt, setSubmittedReceipt] = useState<{
    receipt: LessorApplicationReceipt;
    live: boolean;
  } | null>(null);

  const updateField = <K extends keyof LessorApplicationPayload>(
    key: K,
    value: LessorApplicationPayload[K]
  ) => {
    setStepError(null);
    setForm((prev) => {
      const next = { ...prev, [key]: value };
      if (key === 'contactPhone' || key === 'contactEmail') {
        next.otpVerificationToken = '';
      }
      return next;
    });
    if (key === 'contactPhone' || key === 'contactEmail') {
      setOtpChallenge(null);
      setOtpInput('');
      setOtpMessage(null);
    }
  };

  const toggleSport = (code: string) => {
    setStepError(null);
    setForm((prev) => {
      const exists = prev.sportCodes.includes(code);
      const next = exists ? prev.sportCodes.filter((c) => c !== code) : [...prev.sportCodes, code];
      return { ...prev, sportCodes: next };
    });
  };

  const handleToggleCommitment = (idx: number) => {
    setStepError(null);
    const next = commitments.map((v, i) => (i === idx ? !v : v));
    setCommitments(next);
    setForm((prev) => ({ ...prev, legalCommitmentsAccepted: next.every(Boolean) }));
  };

  const handleRequestOtp = async () => {
    if (!form.contactPhone.trim() || !form.contactEmail.trim()) {
      setStepError(t('lessorExtra.onboarding.otpMissingContactError'));
      return;
    }
    setOtpBusy(true);
    setStepError(null);
    setOtpMessage(null);
    try {
      const challenge = await marketplaceApi.requestLessorOtp(
        form.contactPhone.trim(),
        form.contactEmail.trim()
      );
      setOtpChallenge(challenge);
      setOtpMessage(
        challenge.sandboxOtpHint
          ? t('lessorExtra.onboarding.otpSentWithHint', {
              target: challenge.maskedTarget,
              hint: challenge.sandboxOtpHint,
            })
          : t('lessorExtra.onboarding.otpSent', { target: challenge.maskedTarget })
      );
    } catch (err) {
      setStepError(err instanceof Error ? err.message : t('lessorExtra.onboarding.otpCreateError'));
    } finally {
      setOtpBusy(false);
    }
  };

  const handleVerifyOtp = async () => {
    if (!otpChallenge || otpInput.trim().length !== 6) {
      setStepError(t('lessorExtra.onboarding.otpInvalidLengthError'));
      return;
    }
    setOtpBusy(true);
    setStepError(null);
    try {
      const res = await marketplaceApi.verifyLessorOtp(otpChallenge.challengeId, otpInput.trim());
      if (res.verified) {
        updateField('otpVerificationToken', res.verificationToken);
        setOtpMessage(t('lessorExtra.onboarding.otpVerifiedMsg'));
      }
    } catch (err) {
      setStepError(err instanceof Error ? err.message : t('lessorExtra.onboarding.otpIncorrectError'));
    } finally {
      setOtpBusy(false);
    }
  };

  const goToStep = (target: 2 | 3) => {
    if (target === 2) {
      const check1 = validateLessorStep(1, form);
      if (!check1.valid) {
        setStepError(check1.error);
        return;
      }
      if (!cccdFront || !cccdBack) {
        setStepError(t('lessorExtra.onboarding.missingCccdFilesError'));
        return;
      }
    }
    if (target === 3) {
      const check2 = validateLessorStep(2, form);
      if (!check2.valid) {
        setStepError(check2.error);
        return;
      }
      if (!businessDoc || !courtPhoto) {
        setStepError(t('lessorExtra.onboarding.missingVenueDocsError'));
        return;
      }
    }
    setStepError(null);
    setStep(target);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const check3 = validateLessorStep(3, form);
    if (!check3.valid) {
      setStepError(check3.error);
      return;
    }
    if (!cccdFront || !cccdBack || !businessDoc || !courtPhoto) {
      setStepError(t('lessorExtra.onboarding.missingAllEkycError'));
      return;
    }
    setStepError(null);
    setSubmitting(true);
    try {
      const res = await marketplaceApi.submitLessorApplication(form, {
        cccdFront,
        cccdBack,
        businessDoc,
        courtPhoto,
      });
      setSubmittedReceipt(res);
    } catch (err) {
      setStepError(
        err instanceof Error ? err.message : t('lessorExtra.onboarding.submitError')
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section id="command-center" className="bg-[#F6F8F6] py-12 sm:py-16">
      <div className="mx-auto max-w-[1400px] px-4 sm:px-8 space-y-8">
        <ScrollReveal className="flex flex-col gap-5 border-b border-neutral-200/80 pb-7 lg:flex-row lg:items-end lg:justify-between">
          <div className="max-w-3xl">
            <div className="text-xs font-semibold uppercase tracking-[0.12em] text-[#16422C]">
              {t('lessorExtra.onboarding.eyebrow')}
            </div>
            <h2 className="mt-2 text-3xl sm:text-[40px] font-semibold tracking-[-0.03em] leading-[1.12] text-[#0F172A]">
              {t('lessorExtra.onboarding.heading')}
            </h2>
            <p className="mt-2.5 text-sm text-neutral-600 leading-relaxed">
              {t('lessorExtra.onboarding.subtitle')}
            </p>
          </div>

          <div className="shrink-0 rounded-2xl border border-[#16422C]/20 bg-white px-4 py-3 text-xs">
            <div className="font-semibold text-[#16422C]">{t('lessorExtra.onboarding.progressTitle')}</div>
            <div className="mt-0.5 tabular-nums font-bold text-[#0F172A]">{t('lessorExtra.onboarding.progressStep', { step })}</div>
          </div>
        </ScrollReveal>

        {submittedReceipt ? (
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.3, ease: EXPO_EASE }}
            className="rounded-[28px] border border-[#16422C]/25 bg-white p-7 sm:p-10 shadow-xs space-y-6"
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <span className="rounded-full bg-[#E7F7D4] px-3.5 py-1 text-xs font-bold text-[#204E18]">
                {t('lessorExtra.onboarding.receiptBadge')}
              </span>
              <span className="tabular-nums text-xs font-semibold text-[#0E4F7E]">
                {t('lessorExtra.onboarding.receiptCode', { code: submittedReceipt.receipt.referenceCode })}
              </span>
            </div>

            <div>
              <h3 className="text-2xl font-semibold text-[#0F172A]">
                {t('lessorExtra.onboarding.receiptHeading', { venueName: submittedReceipt.receipt.venueName })}
              </h3>
              <p className="mt-2 text-sm text-neutral-600">
                {t('lessorExtra.onboarding.receiptDesc')}
              </p>
            </div>

            <div className="flex flex-wrap gap-3">
              <ActionButton
                variant="outline"
                size="md"
                onClick={() => {
                  setSubmittedReceipt(null);
                  setForm(DEFAULT_PAYLOAD);
                  setCccdFront(null);
                  setCccdBack(null);
                  setBusinessDoc(null);
                  setCourtPhoto(null);
                  setCommitments([false, false, false, false, false]);
                  setOtpChallenge(null);
                  setOtpInput('');
                  setOtpMessage(null);
                  setStep(1);
                }}
              >
                {t('lessorExtra.onboarding.registerAnotherBtn')}
              </ActionButton>
            </div>
          </motion.div>
        ) : (
          <div className="grid grid-cols-1 gap-7 lg:grid-cols-12">
            {/* LEFT 8 COLS: CLEAN PARTNER REGISTRATION FORM */}
            <form
              onSubmit={handleSubmit}
              className="rounded-[28px] border border-neutral-200/90 bg-white p-5 sm:p-8 shadow-xs lg:col-span-8 space-y-6"
            >
              <div className="grid grid-cols-3 gap-2 rounded-2xl bg-[#F3F4F6] p-1.5 text-xs">
                {[
                  { num: 1 as const, label: t('lessorExtra.onboarding.step1Tab') },
                  { num: 2 as const, label: t('lessorExtra.onboarding.step2Tab') },
                  { num: 3 as const, label: t('lessorExtra.onboarding.step3Tab') },
                ].map((s) => {
                  const active = step === s.num;
                  return (
                    <button
                      key={s.num}
                      type="button"
                      onClick={() => {
                        if (s.num < step) {
                          setStepError(null);
                          setStep(s.num);
                        }
                      }}
                      className={`rounded-xl px-3 py-2 text-center font-semibold transition-all ${
                        active
                          ? 'bg-[#16422C] text-white shadow-xs'
                          : s.num < step
                            ? 'text-[#16422C] hover:bg-white/70'
                            : 'text-neutral-400 cursor-default'
                      }`}
                    >
                      {s.label}
                    </button>
                  );
                })}
              </div>

              {step === 1 && (
                <div className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-lg font-semibold text-[#0F172A]">
                      {t('lessorExtra.onboarding.step1Title')}
                    </h3>
                    <PillSelect
                      prefix={t('lessorExtra.onboarding.businessTypePrefix')}
                      ariaLabel={t('lessorExtra.onboarding.businessTypeAria')}
                      value={form.businessType}
                      onChange={(v) => updateField('businessType', v as LessorBusinessType)}
                      options={[
                        { value: 'HOUSEHOLD_BUSINESS', label: t('lessorExtra.onboarding.businessTypeHousehold') },
                        { value: 'ENTERPRISE', label: t('lessorExtra.onboarding.businessTypeEnterprise') },
                      ]}
                    />
                  </div>

                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div>
                      <label className="mb-1 block text-xs font-medium text-neutral-700">
                        {t('lessorExtra.onboarding.legalEntityLabel')}
                      </label>
                      <input
                        type="text"
                        required
                        placeholder={t('lessorExtra.onboarding.legalEntityPlaceholder')}
                        value={form.legalEntityName}
                        onChange={(e) => updateField('legalEntityName', e.target.value)}
                        className="w-full rounded-xl border border-neutral-200 bg-[#F8F9FA] px-3.5 py-2.5 text-sm text-[#0F172A]"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-medium text-neutral-700">
                        {t('lessorExtra.onboarding.repNameLabel')}
                      </label>
                      <input
                        type="text"
                        required
                        placeholder={t('lessorExtra.onboarding.repNamePlaceholder')}
                        value={form.representativeFullName}
                        onChange={(e) => updateField('representativeFullName', e.target.value)}
                        className="w-full rounded-xl border border-neutral-200 bg-[#F8F9FA] px-3.5 py-2.5 text-sm text-[#0F172A]"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-medium text-neutral-700">
                        {t('lessorExtra.onboarding.dobLabel')}
                      </label>
                      <input
                        type="date"
                        required
                        value={form.representativeDob}
                        onChange={(e) => updateField('representativeDob', e.target.value)}
                        className="w-full rounded-xl border border-neutral-200 bg-[#F8F9FA] px-3.5 py-2.5 text-sm text-[#0F172A]"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-medium text-neutral-700">
                        {t('lessorExtra.onboarding.genderLabel')}
                      </label>
                      <div className="pt-1">
                        <PillSelect
                          prefix={t('lessorExtra.onboarding.genderPrefix')}
                          ariaLabel={t('lessorExtra.onboarding.genderAria')}
                          value={form.representativeGender}
                          onChange={(v) => updateField('representativeGender', v as 'MALE' | 'FEMALE')}
                          options={[
                            { value: 'MALE', label: t('lessorExtra.onboarding.genderMale') },
                            { value: 'FEMALE', label: t('lessorExtra.onboarding.genderFemale') },
                          ]}
                        />
                      </div>
                    </div>

                    <div>
                      <label className="mb-1 block text-xs font-medium text-neutral-700">
                        {t('lessorExtra.onboarding.cccdNumberLabel')}
                      </label>
                      <input
                        type="text"
                        required
                        maxLength={12}
                        placeholder={t('lessorExtra.onboarding.cccdNumberPlaceholder')}
                        value={form.cccdNumber}
                        onChange={(e) => updateField('cccdNumber', e.target.value.replace(/\D/g, ''))}
                        className="w-full rounded-xl border border-neutral-200 bg-[#F8F9FA] px-3.5 py-2.5 tabular-nums text-sm text-[#0F172A]"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-medium text-neutral-700">
                        {t('lessorExtra.onboarding.cccdIssueDateLabel')}
                      </label>
                      <input
                        type="date"
                        required
                        value={form.cccdIssueDate}
                        onChange={(e) => updateField('cccdIssueDate', e.target.value)}
                        className="w-full rounded-xl border border-neutral-200 bg-[#F8F9FA] px-3.5 py-2.5 text-sm text-[#0F172A]"
                      />
                    </div>

                    <label className="flex cursor-pointer flex-col justify-center rounded-xl border border-dashed border-neutral-300 bg-[#F8F9FA] p-3 text-xs hover:border-[#16422C]">
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        onChange={(e) => {
                          setStepError(null);
                          setCccdFront(e.target.files?.[0] ?? null);
                        }}
                        className="sr-only"
                      />
                      <span className="font-semibold text-[#16422C]">{t('lessorExtra.onboarding.cccdFrontLabel')}</span>
                      <span className="mt-1 truncate text-neutral-500">
                        {cccdFront ? t('lessorExtra.onboarding.fileSelected', { name: cccdFront.name }) : t('lessorExtra.onboarding.uploadImageHint')}
                      </span>
                    </label>

                    <label className="flex cursor-pointer flex-col justify-center rounded-xl border border-dashed border-neutral-300 bg-[#F8F9FA] p-3 text-xs hover:border-[#16422C]">
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        onChange={(e) => {
                          setStepError(null);
                          setCccdBack(e.target.files?.[0] ?? null);
                        }}
                        className="sr-only"
                      />
                      <span className="font-semibold text-[#16422C]">{t('lessorExtra.onboarding.cccdBackLabel')}</span>
                      <span className="mt-1 truncate text-neutral-500">
                        {cccdBack ? t('lessorExtra.onboarding.fileSelected', { name: cccdBack.name }) : t('lessorExtra.onboarding.uploadImageHint')}
                      </span>
                    </label>

                    <div>
                      <label className="mb-1 block text-xs font-medium text-neutral-700">
                        {t('lessorExtra.onboarding.phoneLabel')}
                      </label>
                      <input
                        type="tel"
                        required
                        maxLength={10}
                        placeholder="09xxxxxxxx"
                        value={form.contactPhone}
                        onChange={(e) => updateField('contactPhone', e.target.value.replace(/\D/g, ''))}
                        className="w-full rounded-xl border border-neutral-200 bg-[#F8F9FA] px-3.5 py-2.5 tabular-nums text-sm text-[#0F172A]"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-medium text-neutral-700">
                        {t('lessorExtra.onboarding.emailLabel')}
                      </label>
                      <input
                        type="email"
                        required
                        placeholder="partner@company.vn"
                        value={form.contactEmail}
                        onChange={(e) => updateField('contactEmail', e.target.value)}
                        className="w-full rounded-xl border border-neutral-200 bg-[#F8F9FA] px-3.5 py-2.5 text-sm text-[#0F172A]"
                      />
                    </div>
                  </div>

                  {/* OTP Ownership Verification Box */}
                  <div className="rounded-2xl border border-[#0E4F7E]/25 bg-[#F4F8FB] p-4 space-y-3 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-semibold text-[#0E4F7E]">
                        {t('lessorExtra.onboarding.otpSectionTitle')}
                      </span>
                      <ActionButton
                        variant="outline"
                        size="sm"
                        disabled={otpBusy || Boolean(form.otpVerificationToken)}
                        onClick={handleRequestOtp}
                      >
                        {form.otpVerificationToken
                          ? t('lessorExtra.onboarding.otpBtnVerified')
                          : otpChallenge
                            ? t('lessorExtra.onboarding.otpBtnResend')
                            : t('lessorExtra.onboarding.otpBtnSend')}
                      </ActionButton>
                    </div>

                    {otpChallenge && !form.otpVerificationToken && (
                      <div className="flex flex-wrap items-center gap-2">
                        <input
                          type="text"
                          maxLength={6}
                          placeholder={t('lessorExtra.onboarding.otpInputPlaceholder')}
                          value={otpInput}
                          onChange={(e) => setOtpInput(e.target.value.replace(/\D/g, ''))}
                          className="w-44 rounded-xl border border-neutral-200 bg-white px-3.5 py-2 tabular-nums text-xs text-[#0F172A]"
                        />
                        <ActionButton variant="ink" size="sm" disabled={otpBusy} onClick={handleVerifyOtp}>
                          {t('lessorExtra.onboarding.otpVerifyBtn')}
                        </ActionButton>
                      </div>
                    )}

                    {otpMessage && <div className="font-medium text-[#16422C]">{otpMessage}</div>}
                  </div>

                  {stepError && (
                    <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs font-medium text-rose-700">
                      {stepError}
                    </div>
                  )}

                  <div className="flex justify-end pt-3 border-t border-neutral-100">
                    <ActionButton variant="forest" size="md" arrow="right" onClick={() => goToStep(2)}>
                      {t('lessorExtra.onboarding.continueStep2Btn')}
                    </ActionButton>
                  </div>
                </div>
              )}

              {step === 2 && (
                <div className="space-y-4">
                  <h3 className="text-lg font-semibold text-[#0F172A]">
                    {t('lessorExtra.onboarding.step2Title')}
                  </h3>

                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div>
                      <label className="mb-1 block text-xs font-medium text-neutral-700">
                        {t('lessorExtra.onboarding.taxCodeLabel')}
                      </label>
                      <input
                        type="text"
                        required
                        maxLength={14}
                        placeholder={t('lessorExtra.onboarding.taxCodePlaceholder')}
                        value={form.taxCode}
                        onChange={(e) => updateField('taxCode', e.target.value)}
                        className="w-full rounded-xl border border-neutral-200 bg-[#F8F9FA] px-3.5 py-2.5 tabular-nums text-sm text-[#0F172A]"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-medium text-neutral-700">
                        {t('lessorExtra.onboarding.licenseNumberLabel')}
                      </label>
                      <input
                        type="text"
                        required
                        placeholder={t('lessorExtra.onboarding.licenseNumberPlaceholder')}
                        value={form.businessLicenseNumber}
                        onChange={(e) => updateField('businessLicenseNumber', e.target.value)}
                        className="w-full rounded-xl border border-neutral-200 bg-[#F8F9FA] px-3.5 py-2.5 text-sm text-[#0F172A]"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-medium text-neutral-700">
                        {t('lessorExtra.onboarding.licenseDateLabel')}
                      </label>
                      <input
                        type="date"
                        required
                        value={form.businessLicenseIssuedDate}
                        onChange={(e) => updateField('businessLicenseIssuedDate', e.target.value)}
                        className="w-full rounded-xl border border-neutral-200 bg-[#F8F9FA] px-3.5 py-2.5 text-sm text-[#0F172A]"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-medium text-neutral-700">
                        {t('lessorExtra.onboarding.venueNameLabel')}
                      </label>
                      <input
                        type="text"
                        required
                        placeholder={t('lessorExtra.onboarding.venueNamePlaceholder')}
                        value={form.venueName}
                        onChange={(e) => updateField('venueName', e.target.value)}
                        className="w-full rounded-xl border border-neutral-200 bg-[#F8F9FA] px-3.5 py-2.5 text-sm text-[#0F172A]"
                      />
                    </div>

                    <div className="sm:col-span-2">
                      <label className="mb-1 block text-xs font-medium text-neutral-700">
                        {t('lessorExtra.onboarding.venueAddressLabel')}
                      </label>
                      <input
                        type="text"
                        required
                        placeholder={t('lessorExtra.onboarding.venueAddressPlaceholder')}
                        value={form.venueAddress}
                        onChange={(e) => updateField('venueAddress', e.target.value)}
                        className="w-full rounded-xl border border-neutral-200 bg-[#F8F9FA] px-3.5 py-2.5 text-sm text-[#0F172A]"
                      />
                    </div>

                    <div>
                      <label className="mb-1 block text-xs font-medium text-neutral-700">{t('lessorExtra.onboarding.cityLabel')}</label>
                      <input
                        type="text"
                        required
                        value={form.city}
                        onChange={(e) => updateField('city', e.target.value)}
                        className="w-full rounded-xl border border-neutral-200 bg-[#F8F9FA] px-3.5 py-2.5 text-sm text-[#0F172A]"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-medium text-neutral-700">{t('lessorExtra.onboarding.districtLabel')}</label>
                      <input
                        type="text"
                        required
                        placeholder={t('lessorExtra.onboarding.districtPlaceholder')}
                        value={form.district}
                        onChange={(e) => updateField('district', e.target.value)}
                        className="w-full rounded-xl border border-neutral-200 bg-[#F8F9FA] px-3.5 py-2.5 text-sm text-[#0F172A]"
                      />
                    </div>

                    <div className="sm:col-span-2">
                      <div className="mb-1.5 text-xs font-medium text-neutral-700">
                        {t('lessorExtra.onboarding.sportsLabel')}
                      </div>
                      <div className="flex flex-wrap gap-2">
                        {sports.map((sp) => {
                          const picked = form.sportCodes.includes(sp.code);
                          return (
                            <button
                              key={sp.code}
                              type="button"
                              onClick={() => toggleSport(sp.code)}
                              className={`rounded-full px-3 py-1.5 text-xs font-semibold transition-colors ${
                                picked
                                  ? 'bg-[#16422C] text-white'
                                  : 'border border-neutral-200 bg-[#F8F9FA] text-neutral-700'
                              }`}
                            >
                              {sp.name}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div>
                      <label className="mb-1 block text-xs font-medium text-neutral-700">
                        {t('lessorExtra.onboarding.propertyRightLabel')}
                      </label>
                      <PillSelect
                        prefix={t('lessorExtra.onboarding.propertyRightPrefix')}
                        ariaLabel={t('lessorExtra.onboarding.propertyRightAria')}
                        value={form.propertyRightType}
                        onChange={(v) => updateField('propertyRightType', v as PropertyRightType)}
                        options={[
                          { value: 'LEASE_WITH_SUBLEASE', label: t('lessorExtra.onboarding.propertyTypeLease') },
                          { value: 'OWNERSHIP_CERT', label: t('lessorExtra.onboarding.propertyTypeOwnership') },
                          { value: 'PPP_CONCESSION', label: t('lessorExtra.onboarding.propertyTypePpp') },
                        ]}
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-medium text-neutral-700">
                        {t('lessorExtra.onboarding.propertyDocNumberLabel')}
                      </label>
                      <input
                        type="text"
                        required
                        placeholder={t('lessorExtra.onboarding.propertyDocNumberPlaceholder')}
                        value={form.propertyDocumentNumber}
                        onChange={(e) => updateField('propertyDocumentNumber', e.target.value)}
                        className="w-full rounded-xl border border-neutral-200 bg-[#F8F9FA] px-3.5 py-2.5 text-sm text-[#0F172A]"
                      />
                    </div>

                    <div>
                      <label className="mb-1 block text-xs font-medium text-neutral-700">
                        {t('lessorExtra.onboarding.propertyExpiryLabel')}
                      </label>
                      <input
                        type="date"
                        required={form.propertyRightType !== 'OWNERSHIP_CERT'}
                        value={form.propertyExpiryDate}
                        onChange={(e) => updateField('propertyExpiryDate', e.target.value)}
                        className="w-full rounded-xl border border-neutral-200 bg-[#F8F9FA] px-3.5 py-2.5 text-sm text-[#0F172A]"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-medium text-neutral-700">
                        {t('lessorExtra.onboarding.pcccNumberLabel')}
                      </label>
                      <input
                        type="text"
                        required
                        placeholder={t('lessorExtra.onboarding.pcccNumberPlaceholder')}
                        value={form.pcccCertificateNumber}
                        onChange={(e) => updateField('pcccCertificateNumber', e.target.value)}
                        className="w-full rounded-xl border border-neutral-200 bg-[#F8F9FA] px-3.5 py-2.5 text-sm text-[#0F172A]"
                      />
                    </div>

                    <label className="flex cursor-pointer flex-col justify-center rounded-xl border border-dashed border-neutral-300 bg-[#F8F9FA] p-3 text-xs hover:border-[#16422C]">
                      <input
                        type="file"
                        accept=".pdf,image/jpeg,image/png,image/webp"
                        onChange={(e) => {
                          setStepError(null);
                          setBusinessDoc(e.target.files?.[0] ?? null);
                        }}
                        className="sr-only"
                      />
                      <span className="font-semibold text-[#16422C]">{t('lessorExtra.onboarding.businessDocLabel')}</span>
                      <span className="mt-1 truncate text-neutral-500">
                        {businessDoc ? t('lessorExtra.onboarding.fileSelected', { name: businessDoc.name }) : t('lessorExtra.onboarding.uploadPdfOrImageHint')}
                      </span>
                    </label>

                    <label className="flex cursor-pointer flex-col justify-center rounded-xl border border-dashed border-neutral-300 bg-[#F8F9FA] p-3 text-xs hover:border-[#16422C]">
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        onChange={(e) => {
                          setStepError(null);
                          setCourtPhoto(e.target.files?.[0] ?? null);
                        }}
                        className="sr-only"
                      />
                      <span className="font-semibold text-[#16422C]">{t('lessorExtra.onboarding.courtPhotoLabel')}</span>
                      <span className="mt-1 truncate text-neutral-500">
                        {courtPhoto ? t('lessorExtra.onboarding.fileSelected', { name: courtPhoto.name }) : t('lessorExtra.onboarding.uploadCourtPhotoHint')}
                      </span>
                    </label>
                  </div>

                  <div className="space-y-2 rounded-2xl bg-[#F8F9FA] p-3.5 text-xs">
                    <label className="flex items-start gap-2.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={form.fireSafetyConfirmed}
                        onChange={(e) => updateField('fireSafetyConfirmed', e.target.checked)}
                        className="mt-0.5 accent-[#16422C]"
                      />
                      <span>
                        {t('lessorExtra.onboarding.fireSafetyCheck')}
                      </span>
                    </label>
                    <label className="flex items-start gap-2.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={form.sportSafetyConfirmed}
                        onChange={(e) => updateField('sportSafetyConfirmed', e.target.checked)}
                        className="mt-0.5 accent-[#16422C]"
                      />
                      <span>
                        {t('lessorExtra.onboarding.sportSafetyCheck')}
                      </span>
                    </label>
                  </div>

                  {stepError && (
                    <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs font-medium text-rose-700">
                      {stepError}
                    </div>
                  )}

                  <div className="flex items-center justify-between pt-3 border-t border-neutral-100">
                    <ActionButton variant="outline" size="md" arrow="back" onClick={() => setStep(1)}>
                      {t('lessorExtra.onboarding.backStep1Btn')}
                    </ActionButton>
                    <ActionButton variant="forest" size="md" arrow="right" onClick={() => goToStep(3)}>
                      {t('lessorExtra.onboarding.continueStep3Btn')}
                    </ActionButton>
                  </div>
                </div>
              )}

              {step === 3 && (
                <div className="space-y-4">
                  <h3 className="text-lg font-semibold text-[#0F172A]">
                    {t('lessorExtra.onboarding.step3Title')}
                  </h3>

                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div>
                      <label className="mb-1 block text-xs font-medium text-neutral-700">{t('lessorExtra.onboarding.bankLabel')}</label>
                      <PillSelect
                        prefix={t('lessorExtra.onboarding.bankPrefix')}
                        ariaLabel={t('lessorExtra.onboarding.bankAria')}
                        value={form.bankCode}
                        onChange={(v) => updateField('bankCode', v)}
                        options={BANK_OPTIONS}
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-medium text-neutral-700">
                        {t('lessorExtra.onboarding.bankAccountNumberLabel')}
                      </label>
                      <input
                        type="text"
                        required
                        maxLength={19}
                        placeholder={t('lessorExtra.onboarding.bankAccountNumberPlaceholder')}
                        value={form.bankAccountNumber}
                        onChange={(e) => updateField('bankAccountNumber', e.target.value.replace(/\D/g, ''))}
                        className="w-full rounded-xl border border-neutral-200 bg-[#F8F9FA] px-3.5 py-2.5 tabular-nums text-sm text-[#0F172A]"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label className="mb-1 block text-xs font-medium text-neutral-700">
                        {t('lessorExtra.onboarding.bankAccountHolderLabel')}
                      </label>
                      <input
                        type="text"
                        required
                        placeholder={t('lessorExtra.onboarding.bankAccountHolderPlaceholder')}
                        value={form.bankAccountHolder}
                        onChange={(e) => updateField('bankAccountHolder', e.target.value)}
                        className="w-full rounded-xl border border-neutral-200 bg-[#F8F9FA] px-3.5 py-2.5 text-sm uppercase text-[#0F172A]"
                      />
                    </div>
                  </div>

                  <div className="space-y-2.5 rounded-2xl border border-[#16422C]/20 bg-[#F4F8F4] p-4 text-xs">
                    <div className="font-semibold text-[#16422C]">
                      {t('lessorExtra.onboarding.commitmentsHeading')}
                    </div>
                    {[
                      t('lessorExtra.onboarding.commitment1'),
                      t('lessorExtra.onboarding.commitment2'),
                      t('lessorExtra.onboarding.commitment3'),
                      t('lessorExtra.onboarding.commitment4'),
                      t('lessorExtra.onboarding.commitment5'),
                    ].map((text, idx) => (
                      <label key={idx} className="flex items-start gap-2.5 cursor-pointer text-[#0F172A]">
                        <input
                          type="checkbox"
                          checked={commitments[idx]}
                          onChange={() => handleToggleCommitment(idx)}
                          className="mt-0.5 accent-[#16422C]"
                        />
                        <span>{text}</span>
                      </label>
                    ))}
                  </div>

                  {stepError && (
                    <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs font-medium text-rose-700">
                      {stepError}
                    </div>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-neutral-100">
                    <ActionButton variant="outline" size="md" arrow="back" onClick={() => setStep(2)}>
                      {t('lessorExtra.onboarding.backStep2Btn')}
                    </ActionButton>
                    <ActionButton type="submit" variant="forest" size="lg" arrow="right" disabled={submitting}>
                      {submitting ? t('lessorExtra.onboarding.submittingBtn') : t('lessorExtra.onboarding.submitBtn')}
                    </ActionButton>
                  </div>
                </div>
              )}
            </form>

            {/* RIGHT 4 COLS: CLEAN PARTNER PREPARATION GUIDE (NO VALIDATION RULE LEAKS) */}
            <aside className="rounded-[28px] border border-neutral-200/90 bg-white p-6 shadow-xs lg:col-span-4 space-y-5 h-fit">
              <div>
                <span className="text-[11px] font-semibold uppercase tracking-wider text-[#0E4F7E]">
                  {t('lessorExtra.onboarding.guideEyebrow')}
                </span>
                <h3 className="mt-1 text-lg font-semibold text-[#0F172A]">
                  {t('lessorExtra.onboarding.guideHeading')}
                </h3>
                <p className="mt-1.5 text-xs leading-relaxed text-neutral-500">
                  {t('lessorExtra.onboarding.guideSubtitle')}
                </p>
              </div>

              <ul className="space-y-3 text-xs text-neutral-700">
                {[
                  {
                    title: t('lessorExtra.onboarding.guide1Title'),
                    desc: t('lessorExtra.onboarding.guide1Desc'),
                  },
                  {
                    title: t('lessorExtra.onboarding.guide2Title'),
                    desc: t('lessorExtra.onboarding.guide2Desc'),
                  },
                  {
                    title: t('lessorExtra.onboarding.guide3Title'),
                    desc: t('lessorExtra.onboarding.guide3Desc'),
                  },
                  {
                    title: t('lessorExtra.onboarding.guide4Title'),
                    desc: t('lessorExtra.onboarding.guide4Desc'),
                  },
                ].map((item) => (
                  <li
                    key={item.title}
                    className="rounded-2xl border border-neutral-200/70 bg-[#F8F9FA] p-3.5"
                  >
                    <div className="font-semibold text-[#0F172A]">{item.title}</div>
                    <p className="mt-1 text-[11px] leading-relaxed text-neutral-600">{item.desc}</p>
                  </li>
                ))}
              </ul>
            </aside>
          </div>
        )}

        {/* Internal Portal Entry Footer */}
        <ScrollReveal className="flex flex-col justify-between gap-3 rounded-2xl border border-neutral-200/90 bg-white px-5 py-4 sm:flex-row sm:items-center text-xs">
          <div className="text-neutral-600">
            <strong className="text-[#0F172A]">{t('lessorExtra.onboarding.internalFooterTitle')}</strong>{' '}
            {t('lessorExtra.onboarding.internalFooterDesc')}
          </div>
          <ActionButton variant="ink" size="sm" arrow="up-right" onClick={onNavigateInternalLogin} className="shrink-0">
            {t('lessorExtra.onboarding.internalLoginBtn')}
          </ActionButton>
        </ScrollReveal>
      </div>
    </section>
  );
};
