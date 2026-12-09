import React, { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { motion } from 'framer-motion';
import {
  AlertTriangle,
  Building2,
  CheckCircle2,
  Circle,
  Landmark,
  MapPin,
  ShieldCheck,
  UserCheck,
} from 'lucide-react';
import type {
  AuthSession,
  LessorApplicationPayload,
  LessorApplicationReceipt,
  LessorBusinessType,
  OtpChallengeResult,
  PropertyRightType,
  SportTypeItem,
} from '@shared/types/marketplace';
import { marketplaceApi } from '@shared/api/marketplaceApi';
import { computeFileSha256, submitLessorKycApplication } from '@shared/api/lessorKycApi';
import {
  isBankHolderConsistent,
  isCccdIdentityConsistent,
  validateLessorStep,
} from '@shared/utils/lessorLegalValidator';
import { ActionButton, PillSelect } from '@shared/components/ui/FairwayControls';
import { EXPO_EASE, ScrollReveal } from '@shared/components/ui/motionPrimitives';
import { KycDocumentUploadCard } from './KycDocumentUploadCard';
import { VenueLocationPickerCard, isWithinVietnamBounds } from './VenueLocationPickerCard';

interface LessorOnboardingSectionProps {
  session?: AuthSession | null;
  sports: SportTypeItem[];
  onNavigateInternalLogin: () => void;
}

type DocSlotKey = 'cccdFront' | 'cccdBack' | 'selfieWithCccd' | 'businessDoc' | 'facadePhoto' | 'courtPhoto';

const DEFAULT_PAYLOAD: LessorApplicationPayload = {
  otpVerificationToken: '',
  businessType: 'HOUSEHOLD_BUSINESS',
  legalEntityName: '',
  representativeFullName: '',
  representativeDob: '',
  representativeGender: 'MALE',
  cccdNumber: '',
  cccdIssueDate: '',
  cccdIssuePlace: 'Cục Cảnh sát QLHC về TTXH',
  contactPhone: '',
  contactEmail: '',
  taxCode: '',
  businessLicenseNumber: '',
  businessLicenseIssuedDate: '',
  venueName: '',
  venueAddress: '',
  city: 'Hà Nội',
  district: '',
  venueLatitude: null,
  venueLongitude: null,
  locationSource: null,
  locationAccuracyMeters: null,
  locationCapturedAt: null,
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
  session,
  sports,
  onNavigateInternalLogin,
}) => {
  const { t } = useTranslation();
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [form, setForm] = useState<LessorApplicationPayload>(() => ({
    ...DEFAULT_PAYLOAD,
    representativeFullName: session?.fullName?.trim() || '',
    contactEmail: session?.email?.trim() || '',
  }));

  useEffect(() => {
    if (!session) return;
    setForm((prev) => ({
      ...prev,
      contactEmail: prev.contactEmail || session.email?.trim() || '',
      representativeFullName: prev.representativeFullName || session.fullName?.trim() || '',
    }));
  }, [session]);

  // OTP ownership verification state
  const [otpChallenge, setOtpChallenge] = useState<OtpChallengeResult | null>(null);
  const [otpInput, setOtpInput] = useState('');
  const [otpBusy, setOtpBusy] = useState(false);
  const [otpMessage, setOtpMessage] = useState<string | null>(null);

  // 6 distinct eKYC & on-site verification documents (SHA-256 deduplicated client + server)
  const [files, setFiles] = useState<Record<DocSlotKey, File | null>>({
    cccdFront: null,
    cccdBack: null,
    selfieWithCccd: null,
    businessDoc: null,
    facadePhoto: null,
    courtPhoto: null,
  });
  const [fileHashes, setFileHashes] = useState<Partial<Record<DocSlotKey, string>>>({});

  const [commitments, setCommitments] = useState<boolean[]>([false, false, false, false, false]);
  const [submitting, setSubmitting] = useState(false);
  const [stepError, setStepError] = useState<string | null>(null);
  const [submittedReceipt, setSubmittedReceipt] = useState<{
    receipt: LessorApplicationReceipt;
    live: boolean;
  } | null>(null);

  const duplicateSlotKeys = useMemo(() => {
    const byHash = new Map<string, DocSlotKey[]>();
    (Object.entries(fileHashes) as Array<[DocSlotKey, string | undefined]>).forEach(([slot, hash]) => {
      if (!hash) return;
      const list = byHash.get(hash) ?? [];
      list.push(slot);
      byHash.set(hash, list);
    });
    const dupes = new Set<DocSlotKey>();
    byHash.forEach((slots) => {
      if (slots.length > 1) {
        slots.forEach((s) => dupes.add(s));
      }
    });
    return dupes;
  }, [fileHashes]);

  const handleSelectDocFile = async (slot: DocSlotKey, picked: File | null, errorMsg?: string) => {
    if (errorMsg) {
      setStepError(errorMsg);
      return;
    }
    setStepError(null);
    setFiles((prev) => ({ ...prev, [slot]: picked }));
    if (!picked) {
      setFileHashes((prev) => {
        const next = { ...prev };
        delete next[slot];
        return next;
      });
      return;
    }
    const hash = await computeFileSha256(picked);
    setFileHashes((prev) => ({ ...prev, [slot]: hash }));
  };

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

  const hasValidLocation =
    typeof form.venueLatitude === 'number' &&
    typeof form.venueLongitude === 'number' &&
    isWithinVietnamBounds(form.venueLatitude, form.venueLongitude);

  const cccdLooksComplete = form.cccdNumber.length === 12 && Boolean(form.representativeDob);
  const cccdConsistent = useMemo(
    () =>
      isCccdIdentityConsistent(
        form.cccdNumber,
        form.representativeDob,
        form.representativeGender,
        form.cccdIssueDate
      ),
    [form.cccdNumber, form.representativeDob, form.representativeGender, form.cccdIssueDate]
  );

  const bankHolderFilled = form.bankAccountHolder.trim().length >= 3;
  const bankHolderConsistent = useMemo(
    () =>
      isBankHolderConsistent(
        form.businessType,
        form.legalEntityName,
        form.representativeFullName,
        form.bankAccountHolder
      ),
    [form.businessType, form.legalEntityName, form.representativeFullName, form.bankAccountHolder]
  );

  const trustChecklist = useMemo(
    () => [
      {
        label: t('lessorExtra.onboarding.trustCheck1'),
        done: Boolean(session?.userId && form.contactEmail.trim()),
      },
      {
        label: t('lessorExtra.onboarding.trustCheck2'),
        done:
          cccdConsistent &&
          Boolean(files.cccdFront && files.cccdBack && files.selfieWithCccd) &&
          duplicateSlotKeys.size === 0,
      },
      {
        label: t('lessorExtra.onboarding.trustCheck3'),
        done: Boolean(form.otpVerificationToken),
      },
      {
        label: t('lessorExtra.onboarding.trustCheck4'),
        done: validateLessorStep(2, form).valid && Boolean(files.businessDoc),
      },
      {
        label: t('lessorExtra.onboarding.trustCheck5'),
        done: hasValidLocation && Boolean(files.facadePhoto && files.courtPhoto),
      },
      {
        label: t('lessorExtra.onboarding.trustCheck6'),
        done: /^\d{6,19}$/.test(form.bankAccountNumber.trim()) && bankHolderConsistent,
      },
    ],
    [
      t,
      session?.userId,
      form,
      cccdConsistent,
      files,
      duplicateSlotKeys.size,
      hasValidLocation,
      bankHolderConsistent,
    ]
  );
  const completedTrustCount = trustChecklist.filter((item) => item.done).length;

  const goToStep = (target: 2 | 3) => {
    if (duplicateSlotKeys.size > 0) {
      setStepError(t('lessorExtra.onboarding.duplicateFilesError'));
      return;
    }
    if (target === 2) {
      const check1 = validateLessorStep(1, form);
      if (!check1.valid) {
        setStepError(check1.error);
        return;
      }
      if (!files.cccdFront || !files.cccdBack) {
        setStepError(t('lessorExtra.onboarding.missingCccdFilesError'));
        return;
      }
      if (!files.selfieWithCccd) {
        setStepError(t('lessorExtra.onboarding.missingSelfieError'));
        return;
      }
    }
    if (target === 3) {
      const check2 = validateLessorStep(2, form);
      if (!check2.valid) {
        setStepError(check2.error);
        return;
      }
      if (!hasValidLocation) {
        setStepError(t('lessorExtra.onboarding.missingLocationError'));
        return;
      }
      if (!files.businessDoc || !files.courtPhoto) {
        setStepError(t('lessorExtra.onboarding.missingVenueDocsError'));
        return;
      }
      if (!files.facadePhoto) {
        setStepError(t('lessorExtra.onboarding.missingFacadeError'));
        return;
      }
    }
    setStepError(null);
    setStep(target);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (duplicateSlotKeys.size > 0) {
      setStepError(t('lessorExtra.onboarding.duplicateFilesError'));
      return;
    }
    const check3 = validateLessorStep(3, form);
    if (!check3.valid) {
      setStepError(check3.error);
      return;
    }
    if (
      !files.cccdFront ||
      !files.cccdBack ||
      !files.selfieWithCccd ||
      !files.businessDoc ||
      !files.facadePhoto ||
      !files.courtPhoto
    ) {
      setStepError(t('lessorExtra.onboarding.missingAllEkycError'));
      return;
    }
    setStepError(null);
    setSubmitting(true);
    try {
      const res = await submitLessorKycApplication(form, {
        cccdFront: files.cccdFront,
        cccdBack: files.cccdBack,
        selfieWithCccd: files.selfieWithCccd,
        businessDoc: files.businessDoc,
        facadePhoto: files.facadePhoto,
        courtPhoto: files.courtPhoto,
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
            <div className="mt-0.5 tabular-nums font-bold text-[#0F172A]">
              {t('lessorExtra.onboarding.progressStep', { step })} · {t('lessorExtra.onboarding.reviewVerifiedCount', { done: completedTrustCount })}
            </div>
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
                  setForm({
                    ...DEFAULT_PAYLOAD,
                    representativeFullName: session?.fullName?.trim() || '',
                    contactEmail: session?.email?.trim() || '',
                  });
                  setFiles({
                    cccdFront: null,
                    cccdBack: null,
                    selfieWithCccd: null,
                    businessDoc: null,
                    facadePhoto: null,
                    courtPhoto: null,
                  });
                  setFileHashes({});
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
            {/* LEFT 8 COLS: 3-STEP HARDENED IDENTITY & VENUE KYC FORM */}
            <form
              onSubmit={handleSubmit}
              className="rounded-[28px] border border-neutral-200/90 bg-white p-5 sm:p-8 shadow-xs lg:col-span-8 space-y-6"
            >
              {/* Signed-in Account Identity Binding Banner */}
              {session && (
                <div className="flex flex-wrap items-start justify-between gap-3 rounded-2xl border border-[#16422C]/20 bg-[#F4F8F4] px-4 py-3.5 text-xs">
                  <div className="flex items-start gap-2.5 min-w-0">
                    <UserCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#16422C]" />
                    <div className="min-w-0">
                      <div className="font-semibold text-[#16422C]">
                        {t('lessorExtra.onboarding.accountBindingTitle')}
                      </div>
                      <p className="mt-0.5 text-[11.5px] leading-relaxed text-neutral-600">
                        {t('lessorExtra.onboarding.accountBindingDesc')}
                      </p>
                      <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] font-medium text-[#0F172A]">
                        <span>{session.fullName || session.username}</span>
                        {session.email && (
                          <span className="text-[#0E4F7E]">
                            {t('lessorExtra.onboarding.accountEmailLocked')}: <strong>{session.email}</strong>
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                  <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-white px-2.5 py-1 text-[10.5px] font-bold text-[#16422C] border border-[#16422C]/20">
                    <ShieldCheck className="h-3.5 w-3.5" />
                    {t('lessorExtra.onboarding.accountIdentityVerifiedBadge')}
                  </span>
                </div>
              )}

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
                            ? 'text-[#16422C] hover:bg-white/70 cursor-pointer'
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

                    {cccdLooksComplete && (
                      <div
                        className={`sm:col-span-2 flex items-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-medium ${
                          cccdConsistent
                            ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                            : 'border-amber-200 bg-amber-50 text-amber-900'
                        }`}
                      >
                        {cccdConsistent ? (
                          <CheckCircle2 className="h-4 w-4 shrink-0" />
                        ) : (
                          <AlertTriangle className="h-4 w-4 shrink-0" />
                        )}
                        <span>
                          {cccdConsistent
                            ? t('lessorExtra.onboarding.cccdConsistencyOk')
                            : t('lessorExtra.onboarding.cccdConsistencyWarn')}
                        </span>
                      </div>
                    )}

                    <KycDocumentUploadCard
                      id="kyc-cccd-front"
                      label={t('lessorExtra.onboarding.cccdFrontLabel')}
                      hint={t('lessorExtra.onboarding.uploadImageHint')}
                      accept="image/jpeg,image/png,image/webp"
                      capture="environment"
                      file={files.cccdFront}
                      duplicateWarning={duplicateSlotKeys.has('cccdFront')}
                      onSelectFile={(f, err) => void handleSelectDocFile('cccdFront', f, err)}
                    />

                    <KycDocumentUploadCard
                      id="kyc-cccd-back"
                      label={t('lessorExtra.onboarding.cccdBackLabel')}
                      hint={t('lessorExtra.onboarding.uploadImageHint')}
                      accept="image/jpeg,image/png,image/webp"
                      capture="environment"
                      file={files.cccdBack}
                      duplicateWarning={duplicateSlotKeys.has('cccdBack')}
                      onSelectFile={(f, err) => void handleSelectDocFile('cccdBack', f, err)}
                    />

                    <div className="sm:col-span-2">
                      <KycDocumentUploadCard
                        id="kyc-selfie-cccd"
                        label={t('lessorExtra.onboarding.selfieWithCccdLabel')}
                        badge={t('lessorExtra.onboarding.selfieWithCccdBadge')}
                        hint={t('lessorExtra.onboarding.selfieWithCccdHint')}
                        accept="image/jpeg,image/png,image/webp"
                        capture="user"
                        file={files.selfieWithCccd}
                        duplicateWarning={duplicateSlotKeys.has('selfieWithCccd')}
                        onSelectFile={(f, err) => void handleSelectDocFile('selfieWithCccd', f, err)}
                      />
                    </div>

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
                      <label className="mb-1 block text-xs font-medium text-neutral-700">
                        {t('lessorExtra.onboarding.cityLabel')}
                      </label>
                      <input
                        type="text"
                        required
                        value={form.city}
                        onChange={(e) => updateField('city', e.target.value)}
                        className="w-full rounded-xl border border-neutral-200 bg-[#F8F9FA] px-3.5 py-2.5 text-sm text-[#0F172A]"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-medium text-neutral-700">
                        {t('lessorExtra.onboarding.districtLabel')}
                      </label>
                      <input
                        type="text"
                        required
                        placeholder={t('lessorExtra.onboarding.districtPlaceholder')}
                        value={form.district}
                        onChange={(e) => updateField('district', e.target.value)}
                        className="w-full rounded-xl border border-neutral-200 bg-[#F8F9FA] px-3.5 py-2.5 text-sm text-[#0F172A]"
                      />
                    </div>

                    {/* On-site GPS / Google Maps Venue Pin Verification */}
                    <VenueLocationPickerCard
                      value={{
                        venueLatitude: form.venueLatitude,
                        venueLongitude: form.venueLongitude,
                        locationSource: form.locationSource,
                        locationAccuracyMeters: form.locationAccuracyMeters,
                        locationCapturedAt: form.locationCapturedAt,
                      }}
                      onChange={(loc) => {
                        setStepError(null);
                        setForm((prev) => ({ ...prev, ...loc }));
                      }}
                    />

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
                              className={`rounded-full px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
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

                    <div className="sm:col-span-2">
                      <KycDocumentUploadCard
                        id="kyc-business-doc"
                        label={t('lessorExtra.onboarding.businessDocLabel')}
                        hint={t('lessorExtra.onboarding.uploadPdfOrImageHint')}
                        accept=".pdf,image/jpeg,image/png,image/webp"
                        file={files.businessDoc}
                        duplicateWarning={duplicateSlotKeys.has('businessDoc')}
                        onSelectFile={(f, err) => void handleSelectDocFile('businessDoc', f, err)}
                      />
                    </div>

                    <KycDocumentUploadCard
                      id="kyc-facade-photo"
                      label={t('lessorExtra.onboarding.facadePhotoLabel')}
                      badge={t('lessorExtra.onboarding.facadePhotoBadge')}
                      hint={t('lessorExtra.onboarding.facadePhotoHint')}
                      accept="image/jpeg,image/png,image/webp"
                      capture="environment"
                      file={files.facadePhoto}
                      duplicateWarning={duplicateSlotKeys.has('facadePhoto')}
                      onSelectFile={(f, err) => void handleSelectDocFile('facadePhoto', f, err)}
                    />

                    <KycDocumentUploadCard
                      id="kyc-court-photo"
                      label={t('lessorExtra.onboarding.courtPhotoLabel')}
                      hint={t('lessorExtra.onboarding.uploadCourtPhotoHint')}
                      accept="image/jpeg,image/png,image/webp"
                      capture="environment"
                      file={files.courtPhoto}
                      duplicateWarning={duplicateSlotKeys.has('courtPhoto')}
                      onSelectFile={(f, err) => void handleSelectDocFile('courtPhoto', f, err)}
                    />
                  </div>

                  <div className="space-y-2 rounded-2xl bg-[#F8F9FA] p-3.5 text-xs">
                    <label className="flex items-start gap-2.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={form.fireSafetyConfirmed}
                        onChange={(e) => updateField('fireSafetyConfirmed', e.target.checked)}
                        className="mt-0.5 accent-[#16422C]"
                      />
                      <span>{t('lessorExtra.onboarding.fireSafetyCheck')}</span>
                    </label>
                    <label className="flex items-start gap-2.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={form.sportSafetyConfirmed}
                        onChange={(e) => updateField('sportSafetyConfirmed', e.target.checked)}
                        className="mt-0.5 accent-[#16422C]"
                      />
                      <span>{t('lessorExtra.onboarding.sportSafetyCheck')}</span>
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
                      <label className="mb-1 block text-xs font-medium text-neutral-700">
                        {t('lessorExtra.onboarding.bankLabel')}
                      </label>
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
                      {bankHolderFilled && (
                        <div
                          className={`mt-2 flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-medium ${
                            bankHolderConsistent
                              ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                              : 'border-amber-200 bg-amber-50 text-amber-900'
                          }`}
                        >
                          {bankHolderConsistent ? (
                            <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                          ) : (
                            <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                          )}
                          <span>
                            {bankHolderConsistent
                              ? t('lessorExtra.onboarding.bankHolderMatchOk')
                              : t('lessorExtra.onboarding.bankHolderMatchWarn')}
                          </span>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* 4-Layer Trust & Identity Summary Card */}
                  <div className="rounded-2xl border border-neutral-200 bg-[#F8FAFC] p-4 space-y-3 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-semibold text-[#0F172A]">
                        {t('lessorExtra.onboarding.reviewSummaryTitle')}
                      </span>
                      <span className="rounded-full bg-[#E7F7D4] px-2.5 py-0.5 text-[11px] font-bold text-[#16422C]">
                        {t('lessorExtra.onboarding.reviewVerifiedCount', { done: completedTrustCount })}
                      </span>
                    </div>
                    <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                      <div className="rounded-xl border border-neutral-200/80 bg-white p-3">
                        <div className="flex items-center gap-1.5 font-semibold text-[#16422C]">
                          <UserCheck className="h-3.5 w-3.5" />
                          {t('lessorExtra.onboarding.reviewLayer1')}
                        </div>
                        <div className="mt-1 font-medium text-[#0F172A]">{form.representativeFullName || '—'}</div>
                        <div className="text-[11px] text-neutral-500 tabular-nums">
                          CCCD: {form.cccdNumber ? `${form.cccdNumber.slice(0, 3)}******${form.cccdNumber.slice(-3)}` : '—'} · {form.contactPhone || '—'}
                        </div>
                      </div>
                      <div className="rounded-xl border border-neutral-200/80 bg-white p-3">
                        <div className="flex items-center gap-1.5 font-semibold text-[#16422C]">
                          <Building2 className="h-3.5 w-3.5" />
                          {t('lessorExtra.onboarding.reviewLayer2')}
                        </div>
                        <div className="mt-1 font-medium text-[#0F172A]">{form.legalEntityName || '—'}</div>
                        <div className="text-[11px] text-neutral-500 tabular-nums">
                          MST: {form.taxCode || '—'} · GPKD: {form.businessLicenseNumber || '—'}
                        </div>
                      </div>
                      <div className="rounded-xl border border-neutral-200/80 bg-white p-3">
                        <div className="flex items-center gap-1.5 font-semibold text-[#0E4F7E]">
                          <MapPin className="h-3.5 w-3.5" />
                          {t('lessorExtra.onboarding.reviewLayer3')}
                        </div>
                        <div className="mt-1 font-medium text-[#0F172A]">{form.venueName || '—'}</div>
                        <div className="text-[11px] text-neutral-500 tabular-nums">
                          {hasValidLocation
                            ? `${form.venueLatitude?.toFixed(5)}, ${form.venueLongitude?.toFixed(5)}`
                            : `${form.district}, ${form.city}`}
                        </div>
                      </div>
                      <div className="rounded-xl border border-neutral-200/80 bg-white p-3">
                        <div className="flex items-center gap-1.5 font-semibold text-[#0E4F7E]">
                          <Landmark className="h-3.5 w-3.5" />
                          {t('lessorExtra.onboarding.reviewLayer4')}
                        </div>
                        <div className="mt-1 font-medium uppercase text-[#0F172A]">
                          {form.bankAccountHolder || '—'}
                        </div>
                        <div className="text-[11px] text-neutral-500 tabular-nums">
                          {form.bankCode} · {form.bankAccountNumber ? `****${form.bankAccountNumber.slice(-4)}` : '—'}
                        </div>
                      </div>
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

            {/* RIGHT 4 COLS: LIVE 6-POINT TRUST CHECKLIST + PREPARATION GUIDE */}
            <aside className="rounded-[28px] border border-neutral-200/90 bg-white p-6 shadow-xs lg:col-span-4 space-y-5 h-fit">
              <div className="rounded-2xl border border-[#16422C]/20 bg-[#F4F8F4] p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-[#16422C]">
                    {t('lessorExtra.onboarding.trustChecklistTitle')}
                  </span>
                  <span className="rounded-full bg-white px-2.5 py-0.5 text-[11px] font-bold tabular-nums text-[#16422C] border border-[#16422C]/20">
                    {completedTrustCount}/6
                  </span>
                </div>
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-white">
                  <div
                    className="h-full rounded-full bg-[#16422C] transition-all duration-300"
                    style={{ width: `${Math.round((completedTrustCount / 6) * 100)}%` }}
                  />
                </div>
                <ul className="space-y-2 text-[11.5px]">
                  {trustChecklist.map((item) => (
                    <li key={item.label} className="flex items-start gap-2">
                      {item.done ? (
                        <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" />
                      ) : (
                        <Circle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-neutral-300" />
                      )}
                      <span className={item.done ? 'font-medium text-[#0F172A]' : 'text-neutral-500'}>
                        {item.label}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>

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
