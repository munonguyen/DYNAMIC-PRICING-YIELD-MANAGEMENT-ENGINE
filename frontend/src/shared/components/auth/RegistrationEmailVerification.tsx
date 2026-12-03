import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { marketplaceApi } from '@shared/api/marketplaceApi';
import type { AccountVerificationChallenge, AuthSession } from '@shared/types/marketplace';
import { ActionButton } from '@shared/components/ui/FairwayControls';

interface Props {
  username: string;
  password: string;
  onAuthenticated: (session: AuthSession) => void;
  onCancel: () => void;
}

type ChallengeState = AccountVerificationChallenge & { expiresAt: number };

export function RegistrationEmailVerification({ username, password, onAuthenticated, onCancel }: Props) {
  const { t } = useTranslation();
  const [challenge, setChallenge] = useState<ChallengeState | null>(null);
  const [otp, setOtp] = useState('');
  const [action, setAction] = useState<'idle' | 'sending' | 'verifying'>('idle');
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [now, setNow] = useState(() => Date.now());
  const [lastSentAt, setLastSentAt] = useState(0);
  const epochRef = useRef(0);
  const inFlightRef = useRef(false);

  const busy = action !== 'idle';
  const cooldown = lastSentAt > 0 ? Math.max(0, Math.ceil((lastSentAt + 60_000 - now) / 1000)) : 0;
  const otpSeconds = challenge ? Math.max(0, Math.ceil((challenge.expiresAt - now) / 1000)) : 0;
  const otpExpired = Boolean(challenge && otpSeconds === 0);
  const hasSent = lastSentAt > 0 || Boolean(challenge);
  const formattedRemaining = `${Math.floor(otpSeconds / 60)}:${String(otpSeconds % 60).padStart(2, '0')}`;

  useEffect(() => {
    if (!challenge && cooldown <= 0) return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [challenge, cooldown]);

  useEffect(() => {
    epochRef.current += 1;
    inFlightRef.current = false;
    setChallenge(null);
    setOtp('');
    setAction('idle');
    setNotice('');
    setError('');
    setLastSentAt(0);
    return () => {
      epochRef.current += 1;
      inFlightRef.current = false;
    };
  }, [username]);

  const send = async () => {
    if (inFlightRef.current || cooldown > 0) return;
    inFlightRef.current = true;
    const epoch = ++epochRef.current;
    setAction('sending'); setError(''); setNotice(''); setOtp(''); setChallenge(null);
    try {
      const result = await marketplaceApi.requestRegistrationEmailOtp(username, password);
      if (epochRef.current !== epoch) return;
      if (!result.deliveredViaExternalChannel || result.sandboxHintOtp) throw new Error(t('auth.emailOnboarding.realDeliveryRequired'));
      const sentAt = Date.now();
      const expiresIn = Math.max(0, Math.min(300, Number.isFinite(result.expiresInSeconds) ? result.expiresInSeconds : 0));
      setNow(sentAt);
      setLastSentAt(sentAt);
      setChallenge({ ...result, expiresAt: sentAt + expiresIn * 1000 });
      setNotice(result.deliveryMessage || t('auth.emailOnboarding.sentNotice', { target: result.maskedTarget }));
    } catch (e) { if (epochRef.current === epoch) setError(e instanceof Error ? e.message : t('auth.emailOnboarding.sendFailed')); }
    finally { if (epochRef.current === epoch) { inFlightRef.current = false; setAction('idle'); } }
  };

  const verify = async (event: FormEvent) => {
    event.preventDefault();
    if (inFlightRef.current || !challenge || otpSeconds <= 0 || !/^\d{6}$/.test(otp)) return;
    inFlightRef.current = true;
    const epoch = ++epochRef.current;
    setAction('verifying'); setError('');
    try {
      const session = await marketplaceApi.completeRegistrationEmailOtp(challenge.challengeId, otp);
      if (epochRef.current !== epoch) return;
      marketplaceApi.setAccessToken(session.accessToken);
      onAuthenticated(session);
    } catch (e) { if (epochRef.current === epoch) setError(e instanceof Error ? e.message : t('auth.emailOnboarding.verifyFailed')); }
    finally { if (epochRef.current === epoch) { inFlightRef.current = false; setAction('idle'); } }
  };

  const handleCancel = () => {
    epochRef.current += 1;
    inFlightRef.current = false;
    setOtp('');
    onCancel();
  };

  const sendLabel = action === 'sending'
    ? t('auth.emailOnboarding.sending')
    : cooldown > 0
      ? t('auth.emailOnboarding.resendIn', { seconds: cooldown })
      : hasSent ? t('auth.emailOnboarding.resend') : t('auth.emailOnboarding.send');

  return <form className="mt-5 space-y-4 rounded-[24px] border border-[#16422C]/20 bg-[#F4F8F4]/60 p-5 text-sm text-[#0F172A]" onSubmit={event => void verify(event)} noValidate>
    <h2 className="text-base font-bold text-[#16422C]">{t('auth.emailOnboarding.title')}</h2>
    <p className="text-xs leading-relaxed text-neutral-600">{t('auth.emailOnboarding.body')}</p>
    <div className="flex flex-wrap items-center gap-3">
      <ActionButton type="button" variant="outline" disabled={busy || cooldown > 0} onClick={() => void send()}>{sendLabel}</ActionButton>
      {challenge && <span className={`rounded-full px-2.5 py-1 text-xs font-semibold tabular-nums ${otpExpired ? 'bg-rose-100 text-rose-700' : 'bg-[#E7F7D4] text-[#16422C]'}`}>
        {otpExpired ? t('auth.emailOnboarding.expiredBadge') : t('auth.emailOnboarding.expiresIn', { time: formattedRemaining })}
      </span>}
    </div>
    {challenge && <div className="space-y-2.5 rounded-2xl border border-neutral-200 bg-white p-4">
      <label className="block break-words text-xs font-medium text-neutral-700" htmlFor="registration-email-otp">{t('auth.emailOnboarding.code', { target: challenge.maskedTarget })}</label>
      <input id="registration-email-otp" autoComplete="one-time-code" inputMode="numeric" maxLength={6}
        value={otp} placeholder={t('auth.emailOnboarding.otpPlaceholder')} onChange={event => setOtp(event.target.value.replace(/\D/g, ''))}
        aria-invalid={Boolean(error) || otpExpired || undefined} aria-describedby={otpExpired ? 'registration-email-otp-expired' : undefined}
        className="w-full rounded-xl border border-neutral-200 bg-[#F8F9FA] px-3.5 py-2.5 text-center text-base font-semibold tracking-[0.25em] tabular-nums disabled:opacity-60" disabled={busy || otpExpired} />
      {otpExpired && <p id="registration-email-otp-expired" role="alert" className="text-xs text-amber-900">{t('auth.emailOnboarding.expiredHint')}</p>}
      <button type="submit" disabled={busy || otpExpired || !/^\d{6}$/.test(otp)} className="w-full rounded-full bg-[#16422C] px-4 py-3 font-semibold text-white transition hover:bg-[#0F2E1F] disabled:cursor-not-allowed disabled:opacity-50">
        {action === 'verifying' ? t('auth.emailOnboarding.verifying') : t('auth.emailOnboarding.verify')}
      </button>
    </div>}
    {notice && <p role="status" aria-live="polite" className="text-xs text-[#16422C]">{notice}</p>}
    {error && <p role="alert" aria-live="assertive" className="text-xs text-rose-700">{error}</p>}
    <button type="button" className="text-xs font-medium text-neutral-600 underline underline-offset-2 hover:text-[#16422C]" onClick={handleCancel}>{t('auth.emailOnboarding.back')}</button>
  </form>;
}
