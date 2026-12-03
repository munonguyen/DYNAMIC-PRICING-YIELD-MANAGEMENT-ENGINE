import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { KeyRound, MailCheck } from 'lucide-react';
import { marketplaceApi } from '@shared/api/marketplaceApi';
import { ActionButton } from '@shared/components/ui/FairwayControls';

interface Props {
  onBack: () => void;
}

export function PasswordResetForm({ onBack }: Props) {
  const { t } = useTranslation();
  const [email, setEmail] = useState('');
  const [challenge, setChallenge] = useState<{ id: string; expiresAt: number } | null>(null);
  const [otp, setOtp] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [complete, setComplete] = useState(false);
  const [error, setError] = useState('');
  const [sentNotice, setSentNotice] = useState(false);
  const [now, setNow] = useState(Date.now());
  const [resendAt, setResendAt] = useState(0);
  const requestEpoch = useRef(0);

  const secondsLeft = challenge ? Math.max(0, Math.ceil((challenge.expiresAt - now) / 1000)) : 0;
  const resendSeconds = Math.max(0, Math.ceil((resendAt - now) / 1000));
  const expired = Boolean(challenge && secondsLeft === 0);

  useEffect(() => {
    if (!challenge && resendSeconds === 0) return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [challenge, resendSeconds]);

  useEffect(() => () => { requestEpoch.current += 1; }, []);

  const requestCode = async (event?: FormEvent) => {
    event?.preventDefault();
    if (busy || resendSeconds > 0) return;
    const normalized = email.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalized)) {
      setError(t('auth.passwordReset.invalidEmail'));
      return;
    }
    const epoch = ++requestEpoch.current;
    setBusy(true);
    setError('');
    setOtp('');
    try {
      const response = await marketplaceApi.requestPasswordReset(normalized);
      if (requestEpoch.current !== epoch) return;
      const sentAt = Date.now();
      const duration = Math.max(0, Math.min(300, response.expiresInSeconds || 300));
      setNow(sentAt);
      setChallenge({ id: response.challengeId, expiresAt: sentAt + duration * 1000 });
      setResendAt(sentAt + 60_000);
      setSentNotice(true);
    } catch (cause) {
      if (requestEpoch.current === epoch) setError(cause instanceof Error ? cause.message : t('auth.passwordReset.requestFailed'));
    } finally {
      if (requestEpoch.current === epoch) setBusy(false);
    }
  };

  const changeEmail = () => {
    if (busy) return;
    requestEpoch.current += 1;
    setChallenge(null);
    setOtp('');
    setPassword('');
    setConfirmPassword('');
    setResendAt(0);
    setError('');
  };

  const completeReset = async (event: FormEvent) => {
    event.preventDefault();
    if (busy || !challenge || expired || !/^\d{6}$/.test(otp)) return;
    if (!password.trim() || password.length < 8 || password.length > 100) {
      setError(t('auth.passwordReset.passwordLength'));
      return;
    }
    if (password !== confirmPassword) {
      setError(t('auth.passwordReset.passwordMismatch'));
      return;
    }
    const epoch = ++requestEpoch.current;
    setBusy(true);
    setError('');
    try {
      await marketplaceApi.completePasswordReset(challenge.id, otp, password);
      if (requestEpoch.current !== epoch) return;
      setComplete(true);
      setOtp('');
      setPassword('');
      setConfirmPassword('');
    } catch (cause) {
      if (requestEpoch.current === epoch) setError(cause instanceof Error ? cause.message : t('auth.passwordReset.completeFailed'));
    } finally {
      if (requestEpoch.current === epoch) setBusy(false);
    }
  };

  return (
    <section className="mt-5 rounded-[24px] border border-[#16422C]/20 bg-[#F4F8F4]/70 p-5 text-sm text-[#0F172A]" aria-labelledby="password-reset-title">
      <div className="mb-4 flex items-center gap-3">
        <span className="grid h-10 w-10 place-items-center rounded-2xl bg-white text-[#16422C] shadow-sm" aria-hidden="true">
          {complete ? <MailCheck size={19} /> : <KeyRound size={19} />}
        </span>
        <div>
          <h2 id="password-reset-title" className="text-base font-bold text-[#16422C]">
            {complete ? t('auth.passwordReset.doneTitle') : t('auth.passwordReset.title')}
          </h2>
          <p className="mt-0.5 text-xs text-neutral-600">
            {complete ? t('auth.passwordReset.doneBody') : t('auth.passwordReset.body')}
          </p>
        </div>
      </div>

      {!complete && !challenge && (
        <form onSubmit={(event) => void requestCode(event)} className="space-y-3" noValidate>
          <label htmlFor="password-reset-email" className="block text-xs font-medium text-neutral-700">{t('auth.passwordReset.emailLabel')}</label>
          <input id="password-reset-email" type="email" autoComplete="email" inputMode="email" maxLength={160}
            value={email} onChange={(event) => { setEmail(event.target.value); setError(''); }}
            placeholder={t('auth.emailPlaceholder')} disabled={busy}
            className="w-full rounded-xl border border-neutral-200 bg-white px-3.5 py-2.5 text-sm text-[#0F172A] outline-none focus:border-[#16422C]" />
          <ActionButton type="submit" variant="forest" size="lg" fullWidth disabled={busy}>
            {busy ? t('auth.passwordReset.sending') : t('auth.passwordReset.sendCode')}
          </ActionButton>
        </form>
      )}

      {!complete && challenge && (
        <form onSubmit={(event) => void completeReset(event)} className="space-y-3" noValidate>
          {sentNotice && <p role="status" aria-live="polite" className="rounded-xl bg-white/80 px-3.5 py-3 text-xs leading-relaxed text-[#16422C]">{t('auth.passwordReset.sentNotice')}</p>}
          <button type="button" onClick={changeEmail} disabled={busy}
            className="text-xs font-semibold text-[#0E4F7E] underline underline-offset-2 disabled:opacity-50">
            {t('auth.passwordReset.changeEmail')}
          </button>
          <div>
            <label htmlFor="password-reset-code" className="mb-1 block text-xs font-medium text-neutral-700">{t('auth.passwordReset.codeLabel')}</label>
            <input id="password-reset-code" autoComplete="one-time-code" inputMode="numeric" maxLength={6}
              value={otp} onChange={(event) => setOtp(event.target.value.replace(/\D/g, ''))} disabled={busy || expired}
              aria-invalid={Boolean(error) || expired || undefined}
              className="w-full rounded-xl border border-neutral-200 bg-white px-3.5 py-2.5 text-center text-base font-semibold tracking-[0.25em] tabular-nums outline-none focus:border-[#16422C]" />
            <div className="mt-1 flex items-center justify-between gap-2 text-[11px] text-neutral-500">
              <span>{expired ? t('auth.passwordReset.expired') : t('auth.passwordReset.expiresIn', { time: `${Math.floor(secondsLeft / 60)}:${String(secondsLeft % 60).padStart(2, '0')}` })}</span>
              <button type="button" onClick={() => void requestCode()} disabled={busy || resendSeconds > 0}
                className="shrink-0 font-semibold text-[#0E4F7E] underline underline-offset-2 disabled:cursor-not-allowed disabled:text-neutral-400">
                {resendSeconds > 0 ? t('auth.passwordReset.resendIn', { seconds: resendSeconds }) : t('auth.passwordReset.resend')}
              </button>
            </div>
          </div>
          <div>
            <label htmlFor="password-reset-new" className="mb-1 block text-xs font-medium text-neutral-700">{t('auth.passwordReset.newPassword')}</label>
            <input id="password-reset-new" type="password" autoComplete="new-password" minLength={8} maxLength={100}
              value={password} onChange={(event) => { setPassword(event.target.value); setError(''); }} disabled={busy || expired}
              className="w-full rounded-xl border border-neutral-200 bg-white px-3.5 py-2.5 text-sm outline-none focus:border-[#16422C]" />
          </div>
          <div>
            <label htmlFor="password-reset-confirm" className="mb-1 block text-xs font-medium text-neutral-700">{t('auth.passwordReset.confirmPassword')}</label>
            <input id="password-reset-confirm" type="password" autoComplete="new-password" minLength={8} maxLength={100}
              value={confirmPassword} onChange={(event) => { setConfirmPassword(event.target.value); setError(''); }} disabled={busy || expired}
              className="w-full rounded-xl border border-neutral-200 bg-white px-3.5 py-2.5 text-sm outline-none focus:border-[#16422C]" />
          </div>
          <ActionButton type="submit" variant="forest" size="lg" fullWidth
            disabled={busy || expired || !/^\d{6}$/.test(otp) || password.length < 8 || !password.trim() || !confirmPassword}>
            {busy ? t('auth.passwordReset.saving') : t('auth.passwordReset.submit')}
          </ActionButton>
        </form>
      )}

      {complete && <div className="mt-4 rounded-xl border border-emerald-200 bg-white/80 px-3.5 py-3 text-xs leading-relaxed text-[#16422C]" role="status" aria-live="polite">{t('auth.passwordReset.doneNotice')}</div>}
      {error && <p className="mt-3 text-xs text-rose-700" role="alert" aria-live="assertive">{error}</p>}
      <button type="button" onClick={onBack} disabled={busy} className="mt-4 text-xs font-medium text-neutral-600 underline underline-offset-2 hover:text-[#16422C]">
        {t('auth.passwordReset.backToLogin')}
      </button>
    </section>
  );
}
