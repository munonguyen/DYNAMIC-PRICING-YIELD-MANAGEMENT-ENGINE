import { useEffect, useRef, useState } from 'react';
import type { CountryCode } from 'libphonenumber-js/max';
import type { AccountVerificationChallenge, CheckoutContactProfile, VerifiedCheckoutContact } from '@shared/types/marketplace';
import { marketplaceApi } from '@shared/api/marketplaceApi';
import { InternationalPhoneInput } from '@shared/components/ui/InternationalPhoneInput';
import { ActionButton } from '@shared/components/ui/FairwayControls';
import { contactNameError, normalizedContactEmail, normalizedContactPhone } from '@shared/utils/contactDetails';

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
  const { ownerId, reservationId, locked, holdExpired, name, phone, email, country,
    onNameChange, onPhoneChange, onEmailChange, onCountryChange, onAutofill, onVerifiedChange } = props;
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
  const [lastSent, setLastSent] = useState({ EMAIL: 0 });
  const [touched, setTouched] = useState({ name: false, phone: false, email: false });
  const verificationEpoch = useRef(0);
  const normalizedPhone = normalizedContactPhone(phone, country);
  const normalizedEmail = normalizedContactEmail(email);
  const profilePhone = profile?.phone ? normalizedContactPhone(profile.phone, country) : null;
  const phoneVerified = Boolean(normalizedPhone && profile?.phoneVerified && normalizedPhone === profilePhone);
  const emailVerified = Boolean(normalizedEmail && profile?.emailVerified && normalizedEmail === normalizedContactEmail(profile.email));
  const grantMatches = Boolean(grant && grant.channel === 'EMAIL' && grant.reservationId === reservationId
    && Date.parse(grant.validUntil) > now && grant.targetValue === normalizedEmail);
  const verified = emailVerified || grantMatches;
  const verifiedLabel = emailVerified ? 'email trong hồ sơ' : 'email của đơn này';
  const target = normalizedEmail;
  const available = profile?.emailOtpAvailable !== false;
  const cooldown = Math.max(0, Math.ceil((lastSent.EMAIL + 60_000 - now) / 1000));
  const otpSeconds = challenge ? Math.max(0, Math.ceil((challenge.expiresAt - now) / 1000)) : 0;
  const disabled = locked || busy;
  const nameError = touched.name ? contactNameError(name) : null;
  const phoneError = touched.phone && !normalizedPhone ? 'Số điện thoại chưa hợp lệ theo quốc gia đã chọn.' : null;
  const emailError = touched.email && !normalizedEmail ? 'Địa chỉ email chưa đúng định dạng.' : null;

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
  }, [ownerId, target, reservationId]);

  const requestOtp = async () => {
    if (!reservationId || !target || !available || cooldown || disabled || holdExpired) return;
    setBusy(true); setError(null); setNotice(null); setOtp(''); setChallenge(null);
    const epoch = verificationEpoch.current;
    const sentAt = Date.now();
    setLastSent(value => ({ ...value, EMAIL: sentAt }));
    try {
      const value = await marketplaceApi.requestCheckoutContactOtp(reservationId, 'EMAIL', target, country);
      if (verificationEpoch.current !== epoch) return;
      if (!value.deliveredViaExternalChannel || value.sandboxHintOtp) throw Error('Chưa gửi được OTP qua kênh thật. Vui lòng chọn kênh khác.');
      setChallenge({ ...value, target, expiresAt: Date.now() + value.expiresInSeconds * 1000 });
      setNotice(value.deliveryMessage);
    } catch (exception) { if (verificationEpoch.current === epoch) setError(exception instanceof Error ? exception.message : 'Chưa gửi được OTP.'); }
    finally { if (verificationEpoch.current === epoch) setBusy(false); }
  };

  const verifyOtp = async () => {
    if (!reservationId || !challenge || challenge.channel !== 'EMAIL' || challenge.target !== target
      || !/^[0-9]{6}$/.test(otp) || !otpSeconds || disabled || holdExpired) return;
    setBusy(true); setError(null);
    const epoch = verificationEpoch.current;
    try {
      const value = await marketplaceApi.verifyCheckoutContactOtp(reservationId, challenge.challengeId, otp);
      if (verificationEpoch.current !== epoch) return;
      setGrant(value); setOtp(''); setChallenge(null); setNotice('Đã xác thực. Bạn có thể tiếp tục chốt đơn.');
    } catch (exception) { if (verificationEpoch.current === epoch) setError(exception instanceof Error ? exception.message : 'Mã OTP chưa hợp lệ.'); }
    finally { if (verificationEpoch.current === epoch) setBusy(false); }
  };

  return <>
    <div>
      <label htmlFor="booker-name" className="mb-1 block font-medium text-neutral-700">Họ và tên người nhận sân *</label>
      <input id="booker-name" name="customerName" type="text" autoComplete="name" maxLength={150}
        disabled={disabled} value={name} placeholder="Họ và tên đầy đủ"
        onChange={event => onNameChange(event.target.value)} onBlur={() => setTouched(value => ({ ...value, name: true }))}
        aria-invalid={Boolean(nameError) || undefined} aria-describedby="booker-name-help"
        className={`w-full rounded-xl border bg-[#F8F9FA] px-3.5 py-2.5 text-sm text-[#0F172A] ${nameError ? 'border-rose-400' : 'border-neutral-200'}`} />
      <p id="booker-name-help" className={`mt-1 text-[11px] ${nameError ? 'text-rose-700' : 'text-neutral-500'}`}>
        {nameError ?? 'Nhập họ và tên như trên giấy tờ, tối thiểu 2 từ.'}
      </p>
    </div>
    <div>
      <label htmlFor="booker-phone" className="mb-1 block font-medium text-neutral-700">Số điện thoại nhận vé *</label>
      <InternationalPhoneInput id="booker-phone" value={phone} country={country} onChange={onPhoneChange}
        onCountryChange={onCountryChange} disabled={disabled} invalid={Boolean(phoneError)} describedBy="booker-phone-help"
        onBlur={() => setTouched(value => ({ ...value, phone: true }))} />
      <p id="booker-phone-help" className={`mt-1 text-[11px] ${phoneError ? 'text-rose-700' : 'text-neutral-500'}`}>
        {phoneError ?? (phoneVerified ? 'Số điện thoại đã xác thực (không thay thế xác thực email).' : 'Chọn mã quốc gia, sau đó nhập số điện thoại.')}
      </p>
    </div>
    <div>
      <label htmlFor="booker-email" className="mb-1 block font-medium text-neutral-700">Email nhận biên lai *</label>
      <input id="booker-email" name="customerEmail" type="email" autoComplete="email" maxLength={160}
        disabled={disabled} value={email} placeholder="email@domain.com" onChange={event => onEmailChange(event.target.value)}
        onBlur={() => setTouched(value => ({ ...value, email: true }))} aria-invalid={Boolean(emailError) || undefined}
        aria-describedby="booker-email-help"
        className={`w-full rounded-xl border bg-[#F8F9FA] px-3.5 py-2.5 text-sm text-[#0F172A] ${emailError ? 'border-rose-400' : 'border-neutral-200'}`} />
      <p id="booker-email-help" className={`mt-1 text-[11px] ${emailError ? 'text-rose-700' : 'text-neutral-500'}`}>
        {emailError ?? (emailVerified || grantMatches && grant?.channel === 'EMAIL' ? '✓ Email đã xác thực' : 'Gmail hoặc địa chỉ email khác đều được hỗ trợ.')}
      </p>
    </div>
    <div id="checkout-contact-verification" className={`sm:col-span-3 min-w-0 rounded-2xl border p-4 ${verified ? 'border-[#16422C]/25 bg-[#F4F8F4]' : 'border-amber-200 bg-amber-50/40'}`}>
      <p className="text-sm font-semibold text-[#16422C]">{verified ? '✓ Email đã xác thực' : 'Cần xác thực email để tiếp tục'}</p>
      {profileLoading ? <p className="mt-2 text-xs text-neutral-600">Đang kiểm tra thông tin đã xác thực trong hồ sơ…</p>
        : verified ? <p role="status" className="mt-2 text-xs leading-relaxed text-[#16422C]">
          Đang dùng {verifiedLabel} đã xác thực. Số điện thoại vẫn có thể được nhập hoặc chỉnh sửa riêng.
        </p> : locked ? <p className="mt-2 text-xs text-neutral-600">Thông tin liên hệ đã được chốt theo đơn. Kiểm tra trạng thái đơn để tiếp tục.</p> : <>
          <p className="mt-2 text-xs leading-relaxed text-neutral-600">Email phải được xác thực trước khi chốt đơn. Số điện thoại là thông tin nhận vé và không thay thế bước xác thực email.</p>
          {profileError && <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-rose-700">
            <span>Chưa đọc được trạng thái xác thực hồ sơ.</span>
            <button type="button" className="underline" onClick={() => setProfileRevision(value => value + 1)}>Tải lại hồ sơ</button>
          </div>}
          {!reservationId && <p className="mt-2 text-xs text-neutral-600">Bấm giữ sân để xác thực liên hệ ngay tại đây trước khi chốt đơn.</p>}
          {holdExpired && <p className="mt-2 text-xs text-rose-700">Lượt giữ sân đã hết hạn. Vui lòng giữ sân lại trước khi gửi OTP.</p>}
          {!available && <p className="mt-2 text-xs text-amber-900">Gửi email hiện chưa sẵn sàng. Vui lòng thử lại sau khi hệ thống email được cấu hình.</p>}
          <div className="mt-3 flex flex-wrap items-center gap-3">
            <ActionButton variant="outline" size="sm" disabled={!reservationId || !target || profileLoading || !available || disabled || holdExpired || cooldown > 0}
              onClick={() => void requestOtp()}>{busy && !challenge ? 'Đang gửi mã…' : cooldown > 0 ? `Gửi lại sau ${cooldown}s` : 'Gửi mã xác thực email'}</ActionButton>
            {target && <span className="min-w-0 break-all text-xs text-neutral-600">{target}</span>}
          </div>
          {challenge && challenge.target === target && <div className="mt-3 space-y-2">
            <label htmlFor="checkout-contact-otp" className="block text-xs text-neutral-700">Mã OTP gửi tới {challenge.maskedTarget} · {otpSeconds > 0 ? `còn ${Math.floor(otpSeconds / 60)}:${String(otpSeconds % 60).padStart(2, '0')}` : 'đã hết hạn'}</label>
            <div className="flex flex-wrap gap-2">
              <input id="checkout-contact-otp" name="contactOtp" type="text" autoComplete="one-time-code" inputMode="numeric" maxLength={6}
                value={otp} disabled={busy || !otpSeconds} onChange={event => setOtp(event.target.value.replace(/\D/g, ''))}
                placeholder="6 chữ số" className="w-36 rounded-xl border border-neutral-200 bg-white px-3 py-2 text-sm tracking-[0.2em] tabular-nums" />
              <ActionButton variant="forest" size="sm" disabled={busy || holdExpired || !/^[0-9]{6}$/.test(otp) || !otpSeconds}
                onClick={() => void verifyOtp()}>{busy ? 'Đang xác thực…' : 'Xác thực mã OTP'}</ActionButton>
            </div>
          </div>}
        </>}
      {notice && <p role="status" className="mt-2 text-xs text-[#16422C]">{notice}</p>}
      {error && <p role="alert" className="mt-2 text-xs text-rose-700">{error}</p>}
    </div>
  </>;
}
