import type { CountryCode } from 'libphonenumber-js/max';
import React, { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { CheckCircle2, Mail, Phone } from 'lucide-react';
import type { AccountProfile, AccountVerificationChallenge } from '@shared/types/marketplace';
import { marketplaceApi } from '@shared/api/marketplaceApi';
import { ActionButton } from '@shared/components/ui/FairwayControls';
import { contactPhoneCountry, normalizedContactPhone } from '@shared/utils/contactDetails';
import { useEotpDelivery } from '@shared/eotp/useEotpDelivery';
import { phoneApi } from '@shared/eotp/phoneApi';
import { PhoneChannelChoice, usePhoneChannels, type PhoneDeliveryChannel } from '@shared/eotp/PhoneChannelChoice';

function formatDateTime(iso: string | null | undefined, locale: string): string {
  if (!iso) return '—';
  return new Date(iso).toLocaleString(locale, {
    hour: '2-digit',
    minute: '2-digit',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
}

export interface ContactVerificationCardsProps {
  profile: AccountProfile | null;
  email: string;
  phone: string;
  phoneCountry: CountryCode;
  dateLocale: string;
  onVerified: (updated: AccountProfile) => void;
  onPhoneBusyChange?: (busy: boolean) => void;
}

export const ContactVerificationCards: React.FC<ContactVerificationCardsProps> = ({
  profile,
  email,
  phone,
  phoneCountry,
  dateLocale,
  onVerified,
  onPhoneBusyChange,
}) => {
  const { t, i18n } = useTranslation();
  const [emailChallenge, setEmailChallenge] = useState<AccountVerificationChallenge | null>(null);
  const [emailOtpInput, setEmailOtpInput] = useState('');
  const [emailBusy, setEmailBusy] = useState(false);

  const [phoneChallenge, setPhoneChallenge] = useState<AccountVerificationChallenge | null>(null);
  const [phoneOtpInput, setPhoneOtpInput] = useState('');
  const [phoneBusy, setPhoneBusy] = useState(false);
  const [otpFeedback, setOtpFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const phoneEpoch = useRef(0);
  const [deliveryChannel, setDeliveryChannel] = useState<PhoneDeliveryChannel>('sms');
  const phoneChannels = usePhoneChannels(profile?.id);
  const zaloAvailable = phoneChannels.zalo && phoneCountry === 'VN';
  const [lastPhoneSend, setLastPhoneSend] = useState(0);
  const [phoneNow, setPhoneNow] = useState(Date.now());
  const phoneCooldown = Math.max(0, Math.ceil((lastPhoneSend + 60_000 - phoneNow) / 1000));
  useEffect(() => { const timer = setInterval(() => setPhoneNow(Date.now()), 1000); return () => clearInterval(timer); }, []);
  const phoneDelivery = useEotpDelivery(phoneChallenge?.challengeId, i18n.language);

  useEffect(() => {
    setEmailChallenge(null);
    setEmailOtpInput('');
  }, [email]);

  useEffect(() => {
    phoneEpoch.current += 1;
    setOtpFeedback(null);
    setPhoneChallenge(null);
    setPhoneOtpInput('');
    setPhoneBusy(false);
    return () => { phoneEpoch.current += 1; };
  }, [profile?.id, phone, phoneCountry, deliveryChannel]);

  useEffect(() => {
    onPhoneBusyChange?.(phoneBusy);
  }, [onPhoneBusyChange, phoneBusy]);

  const emailMatchesSaved = Boolean(
    profile && email.trim().toLowerCase() === profile.email.trim().toLowerCase()
  );
  const verifiedEmailIsCurrent = Boolean(profile?.emailVerified && emailMatchesSaved);
  const phoneMatchesSaved = Boolean(
    profile &&
      normalizedContactPhone(phone, phoneCountry) ===
        normalizedContactPhone(profile.phone ?? '', contactPhoneCountry(profile.phone))
  );
  const verifiedPhoneIsCurrent = Boolean(profile?.phoneVerified && phoneMatchesSaved && phone.trim());

  const handleRequestOtp = async (channel: 'EMAIL' | 'PHONE') => {
    const epoch = phoneEpoch.current;
    if (channel === 'PHONE' && (phoneBusy || phoneCooldown > 0 || (deliveryChannel === 'zalo' && !zaloAvailable))) return;
    if (channel === 'PHONE') { setLastPhoneSend(Date.now()); setPhoneNow(Date.now()); }
    setOtpFeedback(null);
    if (channel === 'EMAIL') setEmailBusy(true);
    else setPhoneBusy(true);
    try {
      const challenge = channel === 'PHONE'
        ? await phoneApi.requestProfile(normalizedContactPhone(phone, phoneCountry) ?? phone, deliveryChannel)
        : await marketplaceApi.requestAccountVerification('EMAIL', email);
      if (channel === 'PHONE' && epoch !== phoneEpoch.current) return;
      if (channel === 'EMAIL') {
        setEmailChallenge(challenge);
        setEmailOtpInput('');
      } else {
        setPhoneChallenge(challenge);
        setPhoneOtpInput('');
      }
      setOtpFeedback({ type: 'ok', text: challenge.deliveryMessage });
    } catch (err) {
      if (channel === 'PHONE' && epoch !== phoneEpoch.current) return;
      setOtpFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : t('account.profile.otpSendError'),
      });
    } finally {
      if (channel === 'EMAIL') setEmailBusy(false);
      else if (epoch === phoneEpoch.current) setPhoneBusy(false);
    }
  };

  const handleVerifyOtp = async (channel: 'EMAIL' | 'PHONE') => {
    if (channel === 'PHONE' ? phoneBusy : emailBusy) return;
    const epoch = phoneEpoch.current;
    const challenge = channel === 'EMAIL' ? emailChallenge : phoneChallenge;
    const code = channel === 'EMAIL' ? emailOtpInput : phoneOtpInput;
    if (!challenge || !/^\d{6}$/.test(code.trim())) {
      setOtpFeedback({ type: 'err', text: t('account.profile.otp6DigitRequired') });
      return;
    }
    setOtpFeedback(null);
    if (channel === 'EMAIL') setEmailBusy(true);
    else setPhoneBusy(true);
    try {
      const updated = channel === 'PHONE' ? await phoneApi.verifyProfile(challenge.challengeId, code.trim())
        : await marketplaceApi.verifyAccountOtp(challenge.challengeId, code.trim());
      if (channel === 'PHONE' && epoch !== phoneEpoch.current) return;
      if (channel === 'EMAIL') {
        setEmailChallenge(null);
        setEmailOtpInput('');
      } else {
        setPhoneChallenge(null);
        setPhoneOtpInput('');
      }
      setOtpFeedback({
        type: 'ok',
        text:
          channel === 'EMAIL'
            ? t('account.profile.emailVerifiedOk')
            : t('account.profile.phoneVerifiedOk'),
      });
      onVerified(updated);
    } catch (err) {
      if (channel === 'PHONE' && epoch !== phoneEpoch.current) return;
      setOtpFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : t('account.profile.otpVerifyError'),
      });
    } finally {
      if (channel === 'EMAIL') setEmailBusy(false);
      else if (epoch === phoneEpoch.current) setPhoneBusy(false);
    }
  };

  return (
    <div className="min-w-0 lg:col-span-6 space-y-4 sm:space-y-5">
      <p className="text-xs leading-relaxed text-neutral-600">{t('account.profile.otpLeadHint')}</p>
      {otpFeedback && (
        <div
          role={otpFeedback.type === 'err' ? 'alert' : 'status'}
          className={`rounded-2xl border px-4 py-3 text-xs font-medium ${
            otpFeedback.type === 'err'
              ? 'border-rose-200 bg-rose-50 text-rose-800'
              : 'border-emerald-200 bg-emerald-50 text-emerald-800'
          }`}
        >
          {otpFeedback.text}
        </div>
      )}

      <div className="min-w-0 rounded-[28px] border border-neutral-200/90 bg-white p-4 sm:p-6 shadow-xs space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="inline-flex items-center gap-2 text-sm font-bold text-[#0F172A]">
            <Mail className="h-4 w-4 text-[#16422C]" />
            {t('account.profile.emailCardTitle')}
          </div>
          {verifiedEmailIsCurrent ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 text-[11px] font-bold text-emerald-700">
              <CheckCircle2 className="h-3.5 w-3.5" /> {t('account.profile.verified')}
            </span>
          ) : (
            <span className="rounded-full bg-amber-50 border border-amber-200 px-2.5 py-0.5 text-[11px] font-bold text-amber-800">
              {emailMatchesSaved ? t('account.profile.unverified') : t('account.profile.unsavedEmail')}
            </span>
          )}
        </div>
        <p className="break-words text-xs text-neutral-600">
          {t('account.profile.emailToVerify')}{' '}
          <strong>{emailMatchesSaved ? profile?.email || email : email}</strong>
          {verifiedEmailIsCurrent &&
            profile?.emailVerifiedAt &&
            ` • ${t('account.profile.verifiedAt', { time: formatDateTime(profile.emailVerifiedAt, dateLocale) })}`}
        </p>

        {!verifiedEmailIsCurrent && (
          <div className="space-y-3 pt-1">
            <ActionButton
              variant="outline"
              size="sm"
              disabled={emailBusy || !emailMatchesSaved || !email.trim()}
              onClick={() => void handleRequestOtp('EMAIL')}
            >
              {emailBusy ? t('account.profile.sendingOtp') : t('account.profile.sendEmailOtp')}
            </ActionButton>
            {!emailMatchesSaved && (
              <p className="text-xs text-amber-900">{t('account.profile.saveEmailFirst')}</p>
            )}

            {emailChallenge && (
              <div className="min-w-0 break-words rounded-2xl border border-[#0E4F7E]/20 bg-[#F8FAFC] p-3.5 space-y-2.5 text-xs">
                <div className="text-neutral-700">
                  {t('account.profile.enter6DigitTo')} <strong>{emailChallenge.maskedTarget}</strong>{' '}
                  {t('account.profile.expiry5m')}
                </div>
                <div className="flex min-w-0 gap-2">
                  <input
                    type="text"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    aria-label={t('account.profile.otpPlaceholder')}
                    maxLength={6}
                    placeholder={t('account.profile.otpPlaceholder')}
                    value={emailOtpInput}
                    onChange={(e) => setEmailOtpInput(e.target.value.replace(/\D/g, ''))}
                    className="h-11 min-w-0 flex-1 rounded-xl border border-neutral-200 bg-white px-3 py-2 font-mono text-base sm:text-sm tracking-widest"
                  />
                  <ActionButton
                    variant="forest"
                    size="sm"
                    className="min-h-11 shrink-0"
                    disabled={emailBusy}
                    onClick={() => void handleVerifyOtp('EMAIL')}
                  >
                    {t('account.profile.verifyBtn')}
                  </ActionButton>
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      <div className="min-w-0 rounded-[28px] border border-neutral-200/90 bg-white p-4 sm:p-6 shadow-xs space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="inline-flex items-center gap-2 text-sm font-bold text-[#0F172A]">
            <Phone className="h-4 w-4 text-[#0E4F7E]" />
            {t('account.profile.phoneCardTitle')}
          </div>
          {verifiedPhoneIsCurrent ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 text-[11px] font-bold text-emerald-700">
              <CheckCircle2 className="h-3.5 w-3.5" /> {t('account.profile.verified')}
            </span>
          ) : (
            <span className="rounded-full bg-amber-50 border border-amber-200 px-2.5 py-0.5 text-[11px] font-bold text-amber-800">
              {t('account.profile.unverified')}
            </span>
          )}
        </div>
        <p className="break-words text-xs text-neutral-600">
          {t('account.profile.phoneLabelPrefix')}{' '}
          <strong>{phone || t('account.profile.notUpdated')}</strong>
          {verifiedPhoneIsCurrent &&
            profile?.phoneVerifiedAt &&
            ` • ${t('account.profile.verifiedAt', { time: formatDateTime(profile.phoneVerifiedAt, dateLocale) })}`}
        </p>
        <p className="text-xs text-neutral-500">{t('account.profile.emailRequiredNote')}</p>

        {!verifiedPhoneIsCurrent && (
          <div className="space-y-3 pt-1">
            {!phoneMatchesSaved && (
              <p className="text-xs text-amber-900">{t('account.profile.savePhoneFirst')}</p>
            )}
            <PhoneChannelChoice value={deliveryChannel} onChange={setDeliveryChannel} disabled={phoneBusy}
              zaloAvailable={zaloAvailable} language={i18n.language} />
            <ActionButton
              variant="outline"
              size="sm"
              disabled={
                phoneBusy || phoneCooldown > 0 || (deliveryChannel === 'zalo' && !zaloAvailable) ||
                !phone.trim() ||
                !normalizedContactPhone(phone, phoneCountry) ||
                !phoneMatchesSaved
              }
              onClick={() => void handleRequestOtp('PHONE')}
            >
              {phoneBusy ? t('account.profile.creatingOtp') : phoneCooldown > 0 ? `${i18n.language.startsWith('en') ? 'Resend in' : 'Gửi lại sau'} ${phoneCooldown}s` : t('account.profile.sendPhoneOtp')}
            </ActionButton>

            {phoneDelivery.message && <p role="status" className="text-xs text-neutral-600">{phoneDelivery.message}</p>}
            {phoneChallenge && (
              <div className="min-w-0 break-words rounded-2xl border border-[#0E4F7E]/20 bg-[#F8FAFC] p-3.5 space-y-2.5 text-xs">
                <div className="text-neutral-700">
                  {t('account.profile.enter6DigitFor')} <strong>{phoneChallenge.maskedTarget}</strong>{' '}
                  {t('account.profile.expiry5m')}
                </div>
                <div className="flex min-w-0 gap-2">
                  <input
                    type="text"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    aria-label={t('account.profile.otpPlaceholder')}
                    maxLength={6}
                    placeholder={t('account.profile.otpPlaceholder')}
                    value={phoneOtpInput}
                    onChange={(e) => setPhoneOtpInput(e.target.value.replace(/\D/g, ''))}
                    className="h-11 min-w-0 flex-1 rounded-xl border border-neutral-200 bg-white px-3 py-2 font-mono text-base sm:text-sm tracking-widest"
                  />
                  <ActionButton
                    variant="forest"
                    size="sm"
                    className="min-h-11 shrink-0"
                    disabled={phoneBusy}
                    onClick={() => void handleVerifyOtp('PHONE')}
                  >
                    {t('account.profile.verifyBtn')}
                  </ActionButton>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};

