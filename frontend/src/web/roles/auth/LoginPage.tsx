import React, { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { motion, useReducedMotion } from 'framer-motion';
import { Lock } from 'lucide-react';
import type { AuthSession, RoleCode } from '@shared/types/marketplace';
import { marketplaceApi } from '@shared/api/marketplaceApi';
import { ArenaPulseLogo } from '@shared/components/ui/ArenaPulseLogo';
import { EXPO_EASE } from '@shared/components/ui/motionPrimitives';
import { ActionButton } from '@shared/components/ui/FairwayControls';
import { LanguageSwitcher } from '@shared/components/ui/LanguageSwitcher';
import { InlineAlertBanner } from '@shared/components/ui/SystemToast';
import {
  ApiRequestError,
  describeSystemError,
  type DescribedError,
} from '@shared/utils/systemMessages';
import { validateAuthForm } from '@shared/utils/formValidators';

interface LoginPageProps {
  session: AuthSession | null;
  bookingPendingCourtName?: string | null;
  onAuthenticated: (session: AuthSession, preferredRole?: RoleCode) => void;
  onLogout: () => void;
  onBack: () => void;
  onOpenPartnerPortal?: () => void;
}

function shouldSkipAutoVideo(): boolean {
  if (typeof navigator === 'undefined') return false;
  const conn = (navigator as unknown as {
    connection?: { saveData?: boolean; effectiveType?: string };
  }).connection;
  if (!conn) return false;
  if (conn.saveData) return true;
  return conn.effectiveType === 'slow-2g' || conn.effectiveType === '2g';
}

function GoogleLoginButton({ disabled, onClick, link }: {
  disabled: boolean;
  onClick: () => void;
  link?: boolean;
}) {
  return (
    <button type="button" disabled={disabled} onClick={onClick}
      className="flex min-h-11 w-full items-center justify-center gap-3 rounded-full border border-[#747775] bg-white px-4 text-sm font-medium text-[#1f1f1f] hover:bg-neutral-50 disabled:opacity-50">
      <img src="/images/google-g.svg" alt="" width="18" height="18" />
      {link ? 'Liên kết Google' : 'Tiếp tục với Google'}
    </button>
  );
}

export const LoginPage: React.FC<LoginPageProps> = ({
  session,
  bookingPendingCourtName,
  onAuthenticated,
  onLogout,
  onBack,
  onOpenPartnerPortal,
}) => {
  const { t } = useTranslation();
  const prefersReduced = useReducedMotion();
  const videoRef = useRef<HTMLVideoElement | null>(null);

  const [enableVideo, setEnableVideo] = useState<boolean>(false);
  const [videoReady, setVideoReady] = useState<boolean>(false);

  const [authTab, setAuthTab] = useState<'LOGIN' | 'REGISTER'>('LOGIN');
  const [username, setUsername] = useState<string>('');
  const [password, setPassword] = useState<string>('');
  const [fullName, setFullName] = useState<string>('');
  const [email, setEmail] = useState<string>('');
  const [showPassword, setShowPassword] = useState<boolean>(false);
  const [rememberSession, setRememberSession] = useState<boolean>(true);
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [alertError, setAlertError] = useState<DescribedError | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [googleEnabled, setGoogleEnabled] = useState(false);
  const [googleNotice, setGoogleNotice] = useState('');
  const [googleBusy, setGoogleBusy] = useState(false);

  useEffect(() => {
    let mounted = true;
    void marketplaceApi.googleSignInStatus().then(result => {
      if (mounted) setGoogleEnabled(result.enabled);
    }).catch(() => {});
    return () => { mounted = false; };
  }, []);

  useEffect(() => {
    const params = new URLSearchParams(window.location.hash.slice(1));
    const ticket = params.get('googleTicket');
    if (!ticket && !params.has('googleError')) return;
    window.history.replaceState(window.history.state, '', window.location.pathname + window.location.search);
    const proof = window.sessionStorage.getItem('arenapulse.google-proof');
    window.sessionStorage.removeItem('arenapulse.google-proof');
    if (!ticket || !proof) {
      setGoogleNotice('Phiên đăng nhập Google chưa hoàn tất. Vui lòng thử lại.');
      return;
    }
    setGoogleBusy(true);
    void marketplaceApi.completeGoogleSignIn(ticket, proof).then(auth => {
      onAuthenticated(auth, 'USER');
    }).catch(error => {
      setGoogleNotice(error instanceof Error ? error.message : 'Chưa thể đăng nhập Google.');
    }).finally(() => setGoogleBusy(false));
  }, [onAuthenticated]);

  async function startGoogle(link: boolean) {
    setGoogleNotice('');
    setGoogleBusy(true);
    try {
      const started = await marketplaceApi.startGoogleSignIn(link);
      window.sessionStorage.setItem('arenapulse.google-proof', started.proof);
      window.location.assign(started.authorizationUrl);
    } catch (error) {
      setGoogleNotice(error instanceof Error ? error.message : 'Chưa thể mở đăng nhập Google.');
      setGoogleBusy(false);
    }
  }
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  const switchAuthTab = (tab: 'LOGIN' | 'REGISTER') => {
    setAuthTab(tab);
    setAlertError(null);
    setSuccessMsg(null);
    setFieldErrors({});
  };

  const clearFieldError = (...keys: string[]) => {
    setFieldErrors((prev) => {
      if (!keys.some((k) => k in prev)) return prev;
      const next = { ...prev };
      keys.forEach((k) => delete next[k]);
      return next;
    });
  };

  useEffect(() => {
    if (prefersReduced || shouldSkipAutoVideo()) {
      setEnableVideo(false);
      return;
    }
    const raf = window.requestAnimationFrame(() => setEnableVideo(true));
    return () => window.cancelAnimationFrame(raf);
  }, [prefersReduced]);

  useEffect(() => {
    const v = videoRef.current;
    if (!v || !enableVideo) return;
    const sync = () => {
      if (!document.hidden) {
        v.play().catch(() => { });
      } else {
        v.pause();
      }
    };
    document.addEventListener('visibilitychange', sync);
    sync();
    return () => document.removeEventListener('visibilitychange', sync);
  }, [enableVideo]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanUsername = username.trim();
    const cleanFullName = fullName.trim();
    const cleanEmail = email.trim();
    const validation = validateAuthForm({
      mode: authTab,
      username: cleanUsername,
      password,
      fullName: cleanFullName,
      email: cleanEmail,
    });

    if (!validation.valid) {
      setFieldErrors(validation.fieldErrors);
      setSuccessMsg(null);
      setAlertError({
        title: t('notices.alertTitles.validationFailed'),
        message: validation.summaryError ?? t('auth.validation.loginSummary'),
        kind: 'warning',
      });
      return;
    }

    setFieldErrors({});
    setAlertError(null);
    setSuccessMsg(null);
    setSubmitting(true);
    try {
      const auth = await marketplaceApi.authenticate(
        cleanUsername,
        password,
        authTab,
        authTab === 'REGISTER' ? { fullName: cleanFullName, email: cleanEmail } : undefined
      );
      const enrichedAuth: AuthSession = {
        ...auth,
        fullName:
          authTab === 'REGISTER' && cleanFullName
            ? cleanFullName
            : auth.fullName,
        email:
          authTab === 'REGISTER' && cleanEmail
            ? cleanEmail
            : auth.email,
      };
      setSuccessMsg(
        authTab === 'REGISTER'
          ? t('auth.registerSuccess')
          : t('auth.loginSuccess')
      );
      const primaryRole = enrichedAuth.roles?.[0]?.roleCode ?? 'USER';
      onAuthenticated(enrichedAuth, primaryRole);
    } catch (err) {
      if (err instanceof ApiRequestError && err.fieldErrors) {
        setFieldErrors(err.fieldErrors);
      }
      setAlertError(describeSystemError(err, t('auth.fallbackAuthError'), t('notices.alertTitles.authFailed')));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="relative min-h-screen w-full overflow-hidden bg-[#061710] text-white flex flex-col">
      {/* 1. Dedicated Fullscreen 1080p Ambient Sports Video */}
      <div className="absolute inset-0 z-0">
        <img
          src="/videos/login-poster.jpg"
          alt="Không gian sân thể thao chuyên nghiệp"
          fetchPriority="high"
          decoding="async"
          className="h-full w-full object-cover object-center"
        />

        {enableVideo && (
          <video
            ref={videoRef}
            poster="/videos/login-poster.jpg"
            muted
            playsInline
            autoPlay
            loop
            preload="metadata"
            onCanPlay={() => setVideoReady(true)}
            className={`absolute inset-0 h-full w-full object-cover object-center transition-opacity duration-700 ${videoReady ? 'opacity-100' : 'opacity-0'
              }`}
          >
            <source src="/videos/login-ambient.webm" type="video/webm" />
            <source src="/videos/login-ambient.mp4" type="video/mp4" />
          </video>
        )}

        {/* Executive Dark Emerald Editorial Scrim */}
        <div
          className="absolute inset-0 bg-gradient-to-br from-[#061710]/84 via-[#0A2419]/62 to-[#071522]/86"
          aria-hidden="true"
        />
        <div
          className="absolute inset-0 bg-[radial-gradient(circle_at_22%_30%,rgba(22,66,44,0.38),transparent_58%)]"
          aria-hidden="true"
        />
      </div>

      {/* 2. Top Navigation Return Bar */}
      <header className="relative z-20 mx-auto flex w-full max-w-[1360px] items-center justify-between gap-2 px-4 py-4 sm:px-10 sm:py-6">
        <button
          type="button"
          onClick={onBack}
          className="flex min-w-0 items-center text-left focus:outline-none rounded-lg"
        >
          <ArenaPulseLogo variant="light" size="sm" showDomain={false} className="sm:hidden" />
          <ArenaPulseLogo variant="light" size="md" className="hidden sm:inline-flex" />
        </button>

        <div className="flex shrink-0 items-center gap-2">
          <LanguageSwitcher variant="dark" />
          <ActionButton variant="glass" size="sm" arrow="back" onClick={onBack} className="px-3 py-1.5 text-xs">
            <span className="hidden sm:inline">{t('nav.backHome')}</span>
            <span className="sm:hidden">Trang chủ</span>
          </ActionButton>
        </div>
      </header>

      {/* 3. Centered Auth Card Stage */}
      <main className="relative z-20 flex-1 flex items-center justify-center px-5 pb-12 pt-2">
        <motion.div
          initial={prefersReduced ? false : { opacity: 0, y: 16, scale: 0.985 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ duration: 0.45, ease: EXPO_EASE }}
          className="w-full max-w-[440px]"
        >
          <div className="w-full rounded-[28px] border border-white/35 bg-white/96 p-7 sm:p-8 text-[#0F172A] shadow-[0_32px_85px_rgba(0,0,0,0.45)] backdrop-blur-xl">
            {session ? (
              <div className="space-y-5">
                <div className="flex items-center justify-between border-b border-neutral-100 pb-4">
                  <div>
                    <span className="inline-flex rounded-full bg-[#E7F7D4] px-2.5 py-0.5 text-[11px] font-semibold text-[#204E18]">
                      {t('auth.signedInBadge')}
                    </span>
                    <h2 className="mt-2 text-xl font-semibold text-[#0F172A]">
                      {session.fullName}
                    </h2>
                    <p className="text-xs text-neutral-500">
                      @{session.username} • {session.email}
                    </p>
                  </div>
                </div>

                <div className="rounded-2xl bg-[#F8F9FA] p-4 border border-neutral-200/70 text-xs space-y-1.5">
                  <div className="flex justify-between">
                    <span className="text-neutral-500">Trạng thái phiên</span>
                    <span className="font-semibold text-[#16422C]">
                      Đang hoạt động an toàn
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-neutral-500">Quyền truy cập</span>
                    <span className="font-semibold text-[#0F172A]">
                      {session.roles.map((r) => r.roleCode).join(', ')}
                    </span>
                  </div>
                </div>

                <div className="flex flex-col gap-2.5 pt-1">
                  {googleEnabled && session.roles.length === 1 && session.roles[0]?.roleCode === 'USER' && (
                    <GoogleLoginButton disabled={googleBusy} onClick={() => void startGoogle(true)} link />
                  )}
                  {googleNotice && <p role="alert" className="text-sm text-rose-700">{googleNotice}</p>}
                  {session.roles.some((r) => r.roleCode !== 'USER') && onOpenPartnerPortal && (
                    <button
                      type="button"
                      onClick={onOpenPartnerPortal}
                      className="fairway-interactive w-full rounded-full bg-[#16422C] py-3 text-sm font-semibold text-white hover:bg-[#0F172A]"
                    >
                      {t('auth.partnerPortalCta')} →
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={onBack}
                    className={`fairway-interactive w-full rounded-full py-3 text-sm font-semibold ${session.roles.some((r) => r.roleCode !== 'USER')
                      ? 'border border-neutral-200 bg-[#F8FAFC] text-[#0F172A] hover:bg-neutral-100'
                      : 'bg-[#16422C] text-white hover:bg-[#0F172A]'
                      }`}
                  >
                    {t('auth.backHomeCta')} →
                  </button>
                  <button
                    type="button"
                    onClick={onLogout}
                    className="w-full rounded-full border border-neutral-200 bg-white py-2.5 text-xs font-semibold text-neutral-600 hover:border-neutral-400 hover:text-[#0F172A]"
                  >
                    {t('auth.logoutCta')}
                  </button>
                </div>
              </div>
            ) : (
              <>
                {bookingPendingCourtName && (
                  <div className="mb-4 rounded-2xl border border-[#16422C]/25 bg-[#F4F8F4] px-3.5 py-2.5 text-xs text-[#16422C]">
                    <div className="inline-flex items-center gap-1.5 font-bold">
                      <Lock className="h-3.5 w-3.5" />
                      {t('auth.bookingPendingPrefix')}: <strong>{bookingPendingCourtName}</strong>
                    </div>
                  </div>
                )}

                <div className="flex items-center justify-between gap-3">
                  <div>
                    <h2 className="text-xl sm:text-2xl font-semibold tracking-[-0.02em] text-[#0F172A]">
                      {authTab === 'LOGIN' ? t('auth.loginHeading') : t('auth.registerHeading')}
                    </h2>
                    <p className="mt-1 text-xs text-neutral-500">
                      {t('auth.subheading')}
                    </p>
                  </div>
                </div>

                {/* Mode Switcher */}
                <div className="mt-5 grid grid-cols-2 gap-1 rounded-full bg-[#F3F4F6] p-1 border border-neutral-200/70">
                  <button
                    type="button"
                    onClick={() => switchAuthTab('LOGIN')}
                    className={`rounded-full py-2 text-xs font-semibold transition-colors ${authTab === 'LOGIN'
                      ? 'bg-[#0F172A] text-white shadow-xs'
                      : 'text-neutral-600 hover:text-[#0F172A]'
                      }`}
                  >
                    {t('auth.loginTab')}
                  </button>
                  <button
                    type="button"
                    onClick={() => switchAuthTab('REGISTER')}
                    className={`rounded-full py-2 text-xs font-semibold transition-colors ${authTab === 'REGISTER'
                      ? 'bg-[#0F172A] text-white shadow-xs'
                      : 'text-neutral-600 hover:text-[#0F172A]'
                      }`}
                  >
                    {t('auth.registerTab')}
                  </button>
                </div>

                <form noValidate onSubmit={handleSubmit} className="mt-5 space-y-3.5">
                  {authTab === 'REGISTER' && (
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <div>
                        <label
                          htmlFor="login-fullname"
                          className="mb-1 block text-xs font-medium text-neutral-700"
                        >
                          {t('auth.fullNameLabel')}
                        </label>
                        <input
                          id="login-fullname"
                          type="text"
                          placeholder={t('auth.fullNamePlaceholder')}
                          value={fullName}
                          onChange={(e) => {
                            setFullName(e.target.value);
                            clearFieldError('fullName', 'firstName', 'lastName');
                          }}
                          className={`w-full rounded-xl border px-3.5 py-2.5 text-sm text-[#0F172A] placeholder:text-neutral-400 focus:bg-white focus:outline-none ${fieldErrors.fullName || fieldErrors.firstName || fieldErrors.lastName
                            ? 'border-rose-400 bg-rose-50/40 focus:border-rose-600'
                            : 'border-neutral-200 bg-[#F8F9FA] focus:border-[#16422C]'
                            }`}
                        />
                        {(fieldErrors.fullName || fieldErrors.firstName || fieldErrors.lastName) && (
                          <p className="mt-1 text-[11px] font-medium text-rose-600">
                            {fieldErrors.fullName || fieldErrors.firstName || fieldErrors.lastName}
                          </p>
                        )}
                      </div>
                      <div>
                        <label
                          htmlFor="login-email"
                          className="mb-1 block text-xs font-medium text-neutral-700"
                        >
                          {t('auth.emailLabel')}
                        </label>
                        <input
                          id="login-email"
                          type="email"
                          placeholder={t('auth.emailPlaceholder')}
                          value={email}
                          onChange={(e) => {
                            setEmail(e.target.value);
                            clearFieldError('email');
                          }}
                          className={`w-full rounded-xl border px-3.5 py-2.5 text-sm text-[#0F172A] placeholder:text-neutral-400 focus:bg-white focus:outline-none ${fieldErrors.email
                            ? 'border-rose-400 bg-rose-50/40 focus:border-rose-600'
                            : 'border-neutral-200 bg-[#F8F9FA] focus:border-[#16422C]'
                            }`}
                        />
                        {fieldErrors.email && (
                          <p className="mt-1 text-[11px] font-medium text-rose-600">{fieldErrors.email}</p>
                        )}
                      </div>
                    </div>
                  )}

                  <div>
                    <label
                      htmlFor="login-username"
                      className="mb-1 block text-xs font-medium text-neutral-700"
                    >
                      {t('auth.usernameLabel')}
                    </label>
                    <input
                      id="login-username"
                      name="username"
                      type="text"
                      autoComplete="username"
                      placeholder={t('auth.usernamePlaceholder')}
                      value={username}
                      onChange={(e) => {
                        setUsername(e.target.value);
                        clearFieldError('username');
                      }}
                      className={`w-full rounded-xl border px-3.5 py-2.5 text-sm text-[#0F172A] placeholder:text-neutral-400 focus:bg-white focus:outline-none ${fieldErrors.username
                        ? 'border-rose-400 bg-rose-50/40 focus:border-rose-600'
                        : 'border-neutral-200 bg-[#F8F9FA] focus:border-[#16422C]'
                        }`}
                    />
                    {fieldErrors.username && (
                      <p className="mt-1 text-[11px] font-medium text-rose-600">{fieldErrors.username}</p>
                    )}
                  </div>

                  <div>
                    <div className="mb-1 flex items-center justify-between text-xs">
                      <label htmlFor="login-password" className="font-medium text-neutral-700">
                        {t('auth.passwordLabel')}
                      </label>
                      <button
                        type="button"
                        onClick={() => setShowPassword((v) => !v)}
                        className="font-medium text-[#0E4F7E] hover:underline"
                      >
                        {showPassword ? t('auth.hidePassword') : t('auth.showPassword')}
                      </button>
                    </div>
                    <input
                      id="login-password"
                      name="password"
                      type={showPassword ? 'text' : 'password'}
                      autoComplete={authTab === 'LOGIN' ? 'current-password' : 'new-password'}
                      placeholder={authTab === 'REGISTER' ? t('auth.passwordRegisterPlaceholder') : t('auth.passwordPlaceholder')}
                      value={password}
                      onChange={(e) => {
                        setPassword(e.target.value);
                        clearFieldError('password');
                      }}
                      className={`w-full rounded-xl border px-3.5 py-2.5 text-sm text-[#0F172A] placeholder:text-neutral-400 focus:bg-white focus:outline-none ${fieldErrors.password
                        ? 'border-rose-400 bg-rose-50/40 focus:border-rose-600'
                        : 'border-neutral-200 bg-[#F8F9FA] focus:border-[#16422C]'
                        }`}
                    />
                    {fieldErrors.password && (
                      <p className="mt-1 text-[11px] font-medium text-rose-600">{fieldErrors.password}</p>
                    )}
                  </div>

                  <div className="flex items-center justify-between pt-0.5 text-xs">
                    <label className="inline-flex items-center gap-2 text-neutral-600 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={rememberSession}
                        onChange={(e) => setRememberSession(e.target.checked)}
                        className="h-4 w-4 rounded accent-[#16422C]"
                      />
                      <span>{t('auth.rememberSession')}</span>
                    </label>
                    <span className="text-[11px] text-neutral-400">
                      {t('auth.roleAuto')}
                    </span>
                  </div>

                  {alertError && (
                    <InlineAlertBanner
                      kind={alertError.kind}
                      title={alertError.title}
                      message={alertError.message}
                      hint={alertError.hint}
                      onDismiss={() => setAlertError(null)}
                    />
                  )}

                  {successMsg && (
                    <InlineAlertBanner
                      kind="success"
                      title={t('notices.alertTitles.success')}
                      message={successMsg}
                    />
                  )}

                  <ActionButton
                    type="submit"
                    variant="forest"
                    size="lg"
                    fullWidth
                    arrow="right"
                    disabled={submitting}
                    className="mt-1"
                  >
                    {submitting
                      ? t('auth.submitting')
                      : authTab === 'LOGIN'
                        ? t('auth.submitLogin')
                        : t('auth.submitRegister')}
                  </ActionButton>
                  {googleEnabled && <GoogleLoginButton disabled={submitting || googleBusy}
                    onClick={() => void startGoogle(false)} />}
                  {googleNotice && <p role="alert" className="text-sm text-rose-700">{googleNotice}</p>}
                  <a href="/privacy-policy.html" className="self-start text-sm text-[#16422C] underline">Chính sách quyền riêng tư</a>
                </form>
              </>
            )}
          </div>
        </motion.div>
      </main>
    </div>
  );
};

