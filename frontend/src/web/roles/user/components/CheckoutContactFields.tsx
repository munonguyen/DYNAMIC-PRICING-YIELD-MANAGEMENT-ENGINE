import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { CountryCode } from 'libphonenumber-js/max';
import type { AccountVerificationChallenge, CheckoutContactProfile, VerifiedCheckoutContact } from '@shared/types/marketplace';
import { marketplaceApi } from '@shared/api/marketplaceApi';
import { InternationalPhoneInput } from '@shared/components/ui/InternationalPhoneInput';
import { ActionButton } from '@shared/components/ui/FairwayControls';
import { contactNameError, contactPhoneCountry, normalizedContactEmail, normalizedContactPhone } from '@shared/utils/contactDetails';
import { useEotpDelivery } from '@shared/eotp/useEotpDelivery';
import { phoneApi } from '@shared/eotp/phoneApi';
import { PhoneChannelChoice, usePhoneChannels, type PhoneDeliveryChannel } from '@shared/eotp/PhoneChannelChoice';

interface Props {
  ownerId?: string;
  reservationId: string | null;
  locked: boolean;
  holdExpired: boolean;
  name: string;
  phone: string;
  email: string;
  country: CountryCode;
  onNameChange: (value: string) => void;
  onPhoneChange: (value: string) => void;
  onEmailChange: (value: string) => void;
  onCountryChange: (value: CountryCode) => void;
  onAutofill: (profile: CheckoutContactProfile) => void;
  onVerifiedChange: (verified: boolean) => void;
}

export function CheckoutContactFields(props: Props) {
  const { t, i18n } = useTranslation();
  const { ownerId, reservationId, locked, holdExpired, name, phone, country,
    onNameChange, onPhoneChange, onCountryChange, onAutofill, onVerifiedChange } = props;
  const [profile, setProfile] = useState<CheckoutContactProfile | null>(null);
  const [profileLoading, setProfileLoading] = useState(true);
  const [profileError, setProfileError] = useState(false);
  const [profileRevision, setProfileRevision] = useState(0);
  const [grant, setGrant] = useState<VerifiedCheckoutContact | null>(null);
  const [challenge, setChallenge] = useState<(AccountVerificationChallenge & { target: string; expiresAt: number }) | null>(null);
  const [otp, setOtp] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [now, setNow] = useState(Date.now());
  const [lastSent, setLastSent] = useState({ PHONE: 0 });
  const [touched, setTouched] = useState({ name: false, phone: false, email: false });
  const verificationEpoch = useRef(0);
  const [deliveryChannel, setDeliveryChannel] = useState<PhoneDeliveryChannel>('sms');
  const phoneChannels = usePhoneChannels(ownerId);
  const zaloAvailable = phoneChannels.zalo && country === 'VN';
  const normalizedPhone = normalizedContactPhone(phone, country);
  const profilePhone = profile?.phone ? normalizedContactPhone(profile.phone, contactPhoneCountry(profile.phone)) : null;
  const profileEmail = profile?.email ? normalizedContactEmail(profile.email) : null;
  const phoneVerified = Boolean(normalizedPhone && profile?.phoneVerified && normalizedPhone === profilePhone);
  const emailVerified = Boolean(profile?.emailVerified && profileEmail);
  const phoneChangedFromProfile = Boolean(profile?.phoneVerified && profilePhone && normalizedPhone && normalizedPhone !== profilePhone);
  const partialProfilePhoneOnly = phoneVerified && !emailVerified;
  const grantMatches = Boolean(grant && grant.channel === 'PHONE' && grant.reservationId === reservationId
    && Date.parse(grant.validUntil) > now && grant.targetValue === normalizedPhone);
  const profileVerified = phoneVerified && emailVerified;
  const verified = profileVerified || grantMatches;
  const verifiedLabel = profileVerified ? t('userExtra.contactVerify.verifiedSourceProfile') : t('userExtra.contactVerify.verifiedSourceOrder');
  const target = normalizedPhone;
  const available = profile?.phoneOtpAvailable !== false && (deliveryChannel !== 'zalo' || zaloAvailable);
  const phoneDelivery = useEotpDelivery(challenge?.challengeId, i18n.language);
  const cooldown = Math.max(0, Math.ceil((lastSent.PHONE + 60_000 - now) / 1000));
  const otpSeconds = challenge ? Math.max(0, Math.ceil((challenge.expiresAt - now) / 1000)) : 0;
  const hasSentOtp = lastSent.PHONE > 0 || Boolean(challenge);
  const disabled = locked || busy;
  const nameError = touched.name ? contactNameError(name) : null;
  const phoneError = touched.phone && !normalizedPhone ? t('userExtra.contactVerify.phoneError') : null;

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    setProfileLoading(true);
    setProfileError(false);
    setProfile(null);
    if (!ownerId) { setProfileLoading(false); return; }
    marketplaceApi.getCheckoutContactProfile(controller.signal).then(value => {
      if (controller.signal.aborted) return;
      setProfile(value);
      onAutofill(value);
    }).catch(() => { if (!controller.signal.aborted) setProfileError(true); })
      .finally(() => { if (!controller.signal.aborted) setProfileLoading(false); });
    return () => controller.abort();
  }, [ownerId, profileRevision, onAutofill]);

  useEffect(() => {
    setGrant(null);
    if (!ownerId || !reservationId) return;
    const controller = new AbortController();
    marketplaceApi.getCheckoutContactVerification(reservationId, controller.signal).then(value => {
      if (!controller.signal.aborted) setGrant(value);
    }).catch(() => { /* Submission always rechecks the proof on the server. */ });
    return () => controller.abort();
  }, [ownerId, reservationId]);

  useEffect(() => onVerifiedChange(verified), [verified, onVerifiedChange]);
  useEffect(() => {
    verificationEpoch.current += 1;
    setChallenge(null); setOtp(''); setNotice(null); setError(null); setBusy(false);
    return () => { verificationEpoch.current += 1; };
  }, [ownerId, target, reservationId, deliveryChannel]);

  const requestOtp = async () => {
    if (!reservationId || !target || !available || cooldown || disabled || holdExpired) return;
    setBusy(true); setError(null); setNotice(null); setOtp(''); setChallenge(null);
    setLastSent(prev => ({ ...prev, PHONE: Date.now() })); setNow(Date.now());
    const epoch = verificationEpoch.current;
    try {
      const value = await phoneApi.requestCheckout(reservationId, target, country, deliveryChannel);
      if (verificationEpoch.current !== epoch) return;
      if (!value.deliveredViaExternalChannel || value.sandboxHintOtp) throw Error(t('userExtra.contactVerify.otpExternalChannelRequired'));
      const sentAt = Date.now();
      const expiresIn = Math.max(0, Math.min(300, Number.isFinite(value.expiresInSeconds) ? value.expiresInSeconds : 0));
      setNow(sentAt);
      setLastSent(prev => ({ ...prev, PHONE: sentAt }));
      setChallenge({ ...value, target, expiresAt: sentAt + expiresIn * 1000 });
      setNotice(value.deliveryMessage);
    } catch (exception) { if (verificationEpoch.current === epoch) setError(exception instanceof Error ? exception.message : t('userExtra.contactVerify.otpSendFailed')); }
    finally { if (verificationEpoch.current === epoch) setBusy(false); }
  };

  const verifyOtp = async () => {
    if (busy || !reservationId || !challenge || challenge.channel !== 'PHONE' || challenge.target !== target
      || !/^[0-9]{6}$/.test(otp) || !otpSeconds || disabled || holdExpired) return;
    setBusy(true); setError(null);
    const epoch = verificationEpoch.current;
    try {
      const value = await phoneApi.verifyCheckout(reservationId, challenge.challengeId, otp);
      if (verificationEpoch.current !== epoch) return;
      setGrant(value); setOtp(''); setChallenge(null); setNotice(t('userExtra.contactVerify.otpVerifiedNotice'));
    } catch (exception) { if (verificationEpoch.current === epoch) setError(exception instanceof Error ? exception.message : t('userExtra.contactVerify.otpInvalidError')); }
    finally { if (verificationEpoch.current === epoch) setBusy(false); }
  };

  const getOtpDisabled = !reservationId || !target || profileLoading || !available || disabled || holdExpired || cooldown > 0;

  return <>
    <div>
      <label htmlFor="booker-name" className="mb-1.5 block font-medium text-neutral-700">{t('userExtra.contactVerify.nameLabel')}</label>
      <input id="booker-name" name="customerName" type="text" autoComplete="name" maxLength={150}
        disabled={disabled} value={name} placeholder={t('userExtra.contactVerify.namePlaceholder')}
        onChange={event => onNameChange(event.target.value)} onBlur={() => setTouched(value => ({ ...value, name: true }))}
        aria-invalid={Boolean(nameError) || undefined} aria-describedby="booker-name-help"
        className={`min-h-11 w-full rounded-xl border bg-[#F8F9FA] px-3.5 py-2.5 text-sm text-[#0F172A] transition-[border-color,box-shadow,background-color] focus:border-[#16422C] focus:bg-white focus:outline-none focus:ring-3 focus:ring-[#16422C]/10 ${nameError ? 'border-rose-400 bg-white' : 'border-neutral-200'}`} />
      <p id="booker-name-help" className={`mt-1.5 text-[11px] ${nameError ? 'text-rose-700' : 'text-neutral-500'}`}>
        {nameError ?? t('userExtra.contactVerify.nameHelp')}
      </p>
    </div>
    <div>
      <label htmlFor="booker-email" className="mb-1.5 block font-medium text-neutral-700">{t('userExtra.contactVerify.emailLabel')}</label>
      <input id="booker-email" name="customerEmail" type="email" autoComplete="email" maxLength={160}
        readOnly value={emailVerified ? profile?.email ?? '' : ''}
        placeholder={t('userExtra.contactVerify.emailOptionalPlaceholder')}
        aria-describedby="booker-email-help"
        className="min-h-11 w-full rounded-xl border border-neutral-200 bg-[#F8F9FA] px-3.5 py-2.5 text-sm text-[#0F172A]" />
      <p id="booker-email-help" className="mt-1.5 text-[11px] text-neutral-500">
        {emailVerified ? t('userExtra.contactVerify.emailVerifiedBadge') : t('userExtra.contactVerify.emailHelp')}{' '}
        <a href="/account?tab=PROFILE" className="font-medium text-[#16422C] underline underline-offset-2">{t('userExtra.contactVerify.profileEmailLink')}</a>
      </p>
    </div>

    <div id="checkout-contact-verification" className={`sm:col-span-2 min-w-0 rounded-2xl border p-4 sm:p-5 transition-colors ${verified ? 'border-[#16422C]/25 bg-[#F4F8F4]/75' : 'border-neutral-200/90 bg-[#FAFBFA]'}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <label htmlFor="booker-phone" className="text-[13px] font-semibold text-[#0F172A]">
          {verified
            ? (profileVerified ? t('userExtra.contactVerify.profileBypassTitle') : t('userExtra.contactVerify.phoneVerifiedBadge'))
            : t('userExtra.contactVerify.phoneVerifyRequiredTitle')}
        </label>
        {!profileLoading && (
          <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${verified
            ? 'bg-[#16422C] text-white'
            : 'border border-amber-200 bg-amber-50 text-amber-900'}`}>
            {verified ? (
              <>
                <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2.2" className="h-3 w-3" aria-hidden="true">
                  <path d="m3.5 8.5 3 3 6-6.5" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
                {t('userExtra.contactVerify.statusVerifiedShort')}
              </>
            ) : t('userExtra.contactVerify.statusRequiredShort')}
          </span>
        )}
      </div>

      {!verified && !locked && <div className="mt-3"><PhoneChannelChoice value={deliveryChannel} onChange={setDeliveryChannel}
        disabled={busy} zaloAvailable={zaloAvailable} language={i18n.language} /></div>}
      <div className="mt-2.5 flex flex-col gap-2.5 sm:flex-row sm:items-stretch">
        <div className="min-w-0 flex-1">
          <InternationalPhoneInput
            id="booker-phone"
            value={phone}
            country={country}
            onChange={onPhoneChange}
            onCountryChange={onCountryChange}
            disabled={disabled}
            invalid={Boolean(phoneError)}
            describedBy="booker-phone-help"
            onBlur={() => setTouched(value => ({ ...value, phone: true }))}
            surface="white"
          />
        </div>
        {verified ? (
          <div role="status" className="inline-flex min-h-11 shrink-0 items-center justify-center gap-1.5 rounded-xl border border-[#16422C]/25 bg-white px-4 text-xs font-semibold text-[#16422C]">
            <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2.2" className="h-3.5 w-3.5 shrink-0" aria-hidden="true">
              <path d="m3.5 8.5 3 3 6-6.5" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
            <span>{t('userExtra.contactVerify.statusVerifiedShort')}</span>
          </div>
        ) : !locked ? (
          <button
            type="button"
            disabled={getOtpDisabled}
            onClick={() => void requestOtp()}
            className={`inline-flex min-h-11 shrink-0 items-center justify-center rounded-xl border-[1.5px] px-5 text-[13px] font-semibold whitespace-nowrap transition-all ${getOtpDisabled
              ? 'cursor-not-allowed border-neutral-200 bg-neutral-100 text-neutral-400'
              : 'cursor-pointer border-[#16422C] bg-white text-[#16422C] shadow-2xs hover:bg-[#16422C] hover:text-white active:scale-[0.99]'}`}
          >
            {busy && !challenge
              ? t('userExtra.contactVerify.sendingOtp')
              : cooldown > 0
                ? t('userExtra.contactVerify.resendIn', { seconds: cooldown })
                : hasSentOtp
                  ? t('userExtra.contactVerify.resendOtpBtn')
                  : t('userExtra.contactVerify.sendOtpBtn')}
          </button>
        ) : null}
      </div>

      <p id="booker-phone-help" className={`mt-2 text-[11px] leading-relaxed ${phoneError ? 'text-rose-700' : verified ? 'text-[#16422C]' : 'text-neutral-500'}`}>
        {phoneError ?? (profileLoading
          ? t('userExtra.contactVerify.checkingProfile')
          : profileVerified
            ? t('userExtra.contactVerify.profileBypassDescription', { phone: target ?? '', email: profile?.email ?? '' })
            : verified
              ? t('userExtra.contactVerify.usingVerifiedPhone', { source: verifiedLabel })
              : locked
                ? t('userExtra.contactVerify.lockedMessage')
                : partialProfilePhoneOnly
                  ? t('userExtra.contactVerify.partialProfileVerifyHint')
                  : phoneChangedFromProfile
                    ? t('userExtra.contactVerify.phoneChangedRequiresOtp')
                    : t('userExtra.contactVerify.verifyInstruction'))}
      </p>

      {!verified && !locked && !profileLoading && (
        <>
          {profileError && <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-rose-700">
            <span>{t('userExtra.contactVerify.profileLoadError')}</span>
            <button type="button" className="font-medium underline underline-offset-2" onClick={() => setProfileRevision(value => value + 1)}>{t('userExtra.contactVerify.reloadProfileBtn')}</button>
          </div>}
          {!reservationId && <p className="mt-1.5 text-[11px] text-neutral-600">{t('userExtra.contactVerify.holdFirstHint')}</p>}
          {holdExpired && <p role="alert" className="mt-1.5 text-xs text-rose-700">{t('userExtra.contactVerify.holdExpiredError')}</p>}
          {!available && <p role="alert" className="mt-1.5 text-xs text-amber-900">{t('userExtra.contactVerify.phoneServiceUnavailable')}</p>}
        </>
      )}

      {!verified && !locked && challenge && challenge.target === target && (
        <div className="mt-3 rounded-xl border border-[#16422C]/20 bg-white p-3.5 shadow-2xs">
          <label htmlFor="checkout-contact-otp" className="block break-words text-xs font-medium text-neutral-700">
            {t('userExtra.contactVerify.otpLabelPrefix', { target: challenge.maskedTarget })}
            <span className={otpSeconds > 0 ? 'font-semibold tabular-nums text-[#16422C]' : 'font-semibold text-rose-700'}>
              {otpSeconds > 0 ? t('userExtra.contactVerify.otpRemaining', { time: `${Math.floor(otpSeconds / 60)}:${String(otpSeconds % 60).padStart(2, '0')}` }) : t('userExtra.contactVerify.otpExpired')}
            </span>
          </label>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <input id="checkout-contact-otp" name="contactOtp" type="text" autoComplete="one-time-code" inputMode="numeric" maxLength={6}
              value={otp} disabled={busy || !otpSeconds} onChange={event => setOtp(event.target.value.replace(/\D/g, ''))}
              aria-invalid={Boolean(error) || !otpSeconds || undefined}
              placeholder={t('userExtra.contactVerify.otpPlaceholder')}
              className="min-h-10 w-40 rounded-xl border border-neutral-200 bg-[#F8F9FA] px-3.5 py-2 text-sm font-semibold tracking-[0.25em] tabular-nums text-[#0F172A] focus:border-[#16422C] focus:bg-white focus:outline-none focus:ring-3 focus:ring-[#16422C]/10" />
            <ActionButton type="button" variant="forest" size="sm" disabled={busy || holdExpired || !/^[0-9]{6}$/.test(otp) || !otpSeconds}
              onClick={() => void verifyOtp()}>{busy ? t('userExtra.contactVerify.verifyingOtp') : t('userExtra.contactVerify.verifyOtpBtn')}</ActionButton>
          </div>
          {!otpSeconds && <p role="alert" className="mt-2 text-xs text-amber-900">{t('userExtra.contactVerify.otpExpiredHint')}</p>}
        </div>
      )}

      {!verified && phoneDelivery.message && <p role="status" className="mt-2 text-xs text-neutral-600">{phoneDelivery.message}</p>}
      {notice && <p role="status" className="mt-2.5 text-xs font-medium text-[#16422C]">{notice}</p>}
      {error && <p role="alert" className="mt-2.5 text-xs font-medium text-rose-700">{error}</p>}
    </div>
  </>;
}
