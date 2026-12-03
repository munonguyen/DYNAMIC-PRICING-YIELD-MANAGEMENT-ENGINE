import React, { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { motion, useReducedMotion } from 'framer-motion';
import { Check, Lock } from 'lucide-react';
import { useTurnstileProtection } from '@shared/hooks/useTurnstileProtection';
import { getTurnstileCopy } from '@shared/i18n/turnstile';
import { TurnstileChallenge } from '@shared/components/auth/TurnstileChallenge';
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
import { RegistrationEmailVerification } from '@shared/components/auth/RegistrationEmailVerification';
import { PasswordResetForm } from '@shared/components/auth/PasswordResetForm';
import { LegalPolicyModal, type LegalDocTab } from '@shared/components/auth/LegalPolicyModal';

interface LoginPageProps {
  session: AuthSession | null;
  bookingPendingCourtName?: string | null;
  onAuthenticated: (session: AuthSession, preferredRole?: RoleCode) => void;
  onLogout: () => void;
  onBack: () => void;
  onOpenPartnerPortal?: () => void;
}

const GOOGLE_PROOF_STORAGE_KEY = 'arenapulse_google_oauth_proof';

function shouldSkipAutoVideo(): boolean {
  if (typeof navigator === 'undefined') return false;
  const conn = (navigator as unknown as {
    connection?: { saveData?: boolean; effectiveType?: string };
  }).connection;
  if (!conn) return false;
  if (conn.saveData) return true;
  return conn.effectiveType === 'slow-2g' || conn.effectiveType === '2g';
}

export const LoginPage: React.FC<LoginPageProps> = ({
  session,
  bookingPendingCourtName,
  onAuthenticated,
  onLogout,
  onBack,
  onOpenPartnerPortal,
}) => {
  const { t, i18n } = useTranslation();
  const securityCopy = getTurnstileCopy(i18n.resolvedLanguage || i18n.language);
  const [verificationCredentials, setVerificationCredentials] = useState<{ username: string; password: string } | null>(null);
  const [passwordResetOpen, setPasswordResetOpen] = useState(false);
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
  const [acceptedLegalTerms, setAcceptedLegalTerms] = useState<boolean>(false);
  const [legalDocOpen, setLegalDocOpen] = useState<LegalDocTab | null>(null);
  const [submitting, setSubmitting] = useState<boolean>(false);
  const submittingRef = useRef(false);
  const [alertError, setAlertError] = useState<DescribedError | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [googleEnabled, setGoogleEnabled] = useState<boolean>(false);
  const [googleBusy, setGoogleBusy] = useState<boolean>(false);
  const googleExchangeStarted = useRef<boolean>(false);
  const { turnstileConfig, turnstileConfigLoading, turnstileConfigError, turnstileToken,
    turnstileResetKey, handleTurnstileToken, resetTurnstile, refreshTurnstileConfig,
    registrationProtectionEnabled, turnstileAction, turnstileRequired, passwordSecurityBlocked,
  } = useTurnstileProtection(!!session, authTab);

  const switchAuthTab = (tab: 'LOGIN' | 'REGISTER') => {
    setAuthTab(tab);
    resetTurnstile();
    setPasswordResetOpen(false);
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

  useEffect(() => {
    let active = true;
    marketplaceApi
      .googleSignInStatus()
      .then((res) => {
        if (active) setGoogleEnabled(Boolean(res?.enabled));
      })
      .catch(() => { });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (session || googleExchangeStarted.current) return;
    const rawHash = window.location.hash.replace(/^#/, '');
    const match = /^(?:googleTicket=([A-Za-z0-9_-]{43})|googleError=1)$/.exec(rawHash);
    if (!match) return;

    googleExchangeStarted.current = true;
    try {
      window.history.replaceState(null, '', window.location.pathname + window.location.search);
    } catch { /* Ignore history errors in restricted frames */ }

    let proof: string | null = null;
    try {
      proof = window.sessionStorage.getItem(GOOGLE_PROOF_STORAGE_KEY);
      window.sessionStorage.removeItem(GOOGLE_PROOF_STORAGE_KEY);
    } catch { /* Ignore storage errors */ }

    if (!match[1] || !proof) {
      setAlertError({
        title: t('notices.alertTitles.authFailed'),
        message: t('auth.googleFailed'),
        kind: 'error',
      });
      return;
    }

    setGoogleBusy(true);
    setAlertError(null);
    marketplaceApi
      .completeGoogleSignIn(match[1], proof)
      .then((auth) => {
        setSuccessMsg(t('auth.loginSuccess'));
        const primaryRole = auth.roles?.[0]?.roleCode ?? 'USER';
        onAuthenticated(auth, primaryRole);
      })
      .catch((err) => {
        setAlertError(describeSystemError(err, t('auth.googleFailed'), t('notices.alertTitles.authFailed')));
      })
      .finally(() => {
        setGoogleBusy(false);
      });
  }, [onAuthenticated, session, t]);

  const handleGoogleLogin = async () => {
    if (!acceptedLegalTerms) {
      const termsMsg = t('auth.validation.termsRequired');
      setFieldErrors((prev) => ({ ...prev, terms: termsMsg }));
      setSuccessMsg(null);
      setAlertError({
        title: t('notices.alertTitles.validationFailed'),
        message: termsMsg,
        kind: 'warning',
      });
      return;
    }
    setAlertError(null);
    setSuccessMsg(null);
    setGoogleBusy(true);
    try {
      const started = await marketplaceApi.startGoogleSignIn();
      if (!started.authorizationUrl.startsWith('https://accounts.google.com/')) {
        throw new Error(t('auth.googleFailed'));
      }
      window.sessionStorage.setItem(GOOGLE_PROOF_STORAGE_KEY, started.proof);
      window.location.assign(started.authorizationUrl);
    } catch (err) {
      try {
        window.sessionStorage.removeItem(GOOGLE_PROOF_STORAGE_KEY);
      } catch { /* Ignore */ }
      setAlertError(describeSystemError(err, t('auth.googleFailed'), t('notices.alertTitles.authFailed')));
      setGoogleBusy(false);
    }
  };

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
      acceptedTerms: acceptedLegalTerms,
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

    if (submittingRef.current || googleBusy) return;
    if (passwordSecurityBlocked) {
      setAlertError({
        title: securityCopy.title,
        message: turnstileConfigError ? securityCopy.configError : securityCopy.required,
        kind: 'warning',
      });
      return;
    }

    setFieldErrors({});
    setAlertError(null);
    setSuccessMsg(null);
    submittingRef.current = true;
    setSubmitting(true);
    try {
      if (authTab === 'REGISTER' && (registrationProtectionEnabled || !turnstileConfig?.enabled)) {
        await marketplaceApi.registerAccount({ username: cleanUsername, password,
          fullName: cleanFullName, email: cleanEmail,
          turnstileToken: registrationProtectionEnabled ? turnstileToken ?? undefined : undefined });
        setVerificationCredentials({ username: cleanUsername, password });
        return;
      }
      const auth = await marketplaceApi.authenticate(
        cleanUsername,
        password,
        authTab,
        authTab === 'REGISTER' ? { fullName: cleanFullName, email: cleanEmail } : undefined,
        turnstileRequired ? turnstileToken ?? undefined : undefined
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
      if (err instanceof ApiRequestError && err.code?.startsWith('AUTH_TURNSTILE_')) {
        refreshTurnstileConfig();
      }
      if (err instanceof ApiRequestError && err.code === 'AUTH_EMAIL_VERIFICATION_REQUIRED') {
        setVerificationCredentials({ username: cleanUsername, password });
        setAlertError(null);
        return;
      }
      if (err instanceof ApiRequestError && err.fieldErrors) {
        setFieldErrors(err.fieldErrors);
      }
      setAlertError(describeSystemError(err, t('auth.fallbackAuthError'), t('notices.alertTitles.authFailed')));
    } finally {
      // A response token is redeemed once, including a failed credentials attempt.
      resetTurnstile();
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  return (
    <div className="relative min-h-dvh w-full overflow-hidden bg-[#061710] text-white flex flex-col">
      {/* 1. Dedicated Fullscreen 1080p Ambient Sports Video */}
      <div className="absolute inset-0 z-0">
        <img
          src="/videos/login-poster.jpg"
          alt={t('auth.posterAlt')}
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
            <span className="sm:hidden">{t('nav.home')}</span>
          </ActionButton>
        </div>
      </header>

      {/* 3. Centered Auth Card Stage */}
      <main className="relative z-20 flex-1 flex items-center justify-center px-4 pb-[max(2rem,env(safe-area-inset-bottom))] pt-2 sm:px-5 sm:pb-12">
        <motion.div
          initial={prefersReduced ? false : { opacity: 0, y: 16, scale: 0.985 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ duration: 0.45, ease: EXPO_EASE }}
          className="w-full max-w-[440px]"
        >
          <div className="w-full rounded-[28px] border border-white/35 bg-white/96 p-5 sm:p-8 text-[#0F172A] shadow-[0_32px_85px_rgba(0,0,0,0.45)] backdrop-blur-xl">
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
                    <span className="text-neutral-500">{t('auth.sessionStatusLabel')}</span>
                    <span className="font-semibold text-[#16422C]">
                      {t('auth.sessionActive')}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-neutral-500">{t('auth.accessRoleLabel')}</span>
                    <span className="font-semibold text-[#0F172A]">
                      {session.roles.map((r) => r.roleCode).join(', ')}
                    </span>
                  </div>
                </div>

                <div className="flex flex-col gap-2.5 pt-1">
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

                {verificationCredentials ? <RegistrationEmailVerification
                  {...verificationCredentials}
                  onAuthenticated={auth => { setVerificationCredentials(null); onAuthenticated(auth, auth.roles?.[0]?.roleCode ?? 'USER'); }}
                  onCancel={() => { setVerificationCredentials(null); setAuthTab('LOGIN'); setPassword(''); }}
                /> : passwordResetOpen ? <PasswordResetForm onBack={() => { setPasswordResetOpen(false); setAuthTab('LOGIN'); setPassword(''); }} /> : (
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

                  {authTab === 'LOGIN' && (
                    <div className="flex justify-end -mt-1">
                      <button type="button" onClick={() => { setPasswordResetOpen(true); setAlertError(null); setSuccessMsg(null); }}
                        className="text-xs font-semibold text-[#0E4F7E] underline underline-offset-2 hover:text-[#16422C]">
                        {t('auth.forgotPassword')}
                      </button>
                    </div>
                  )}

                  <div>
                    <div className="flex items-start gap-2.5 text-xs leading-relaxed text-[#0F172A]">
                      <label
                        htmlFor="login-legal-consent"
                        className="relative mt-0.5 inline-flex shrink-0 cursor-pointer items-center justify-center"
                      >
                        <input
                          id="login-legal-consent"
                          type="checkbox"
                          checked={acceptedLegalTerms}
                          onChange={(e) => {
                            setAcceptedLegalTerms(e.target.checked);
                            clearFieldError('terms');
                          }}
                          className="peer sr-only"
                        />
                        <span
                          aria-hidden="true"
                          className={`flex h-[18px] w-[18px] items-center justify-center rounded-[5px] border transition ${
                            acceptedLegalTerms
                              ? 'border-[#0284C7] bg-[#0284C7] text-white shadow-xs'
                              : fieldErrors.terms
                                ? 'border-rose-400 bg-rose-50/40'
                                : 'border-neutral-300 bg-white hover:border-[#0284C7]'
                          } peer-focus-visible:ring-2 peer-focus-visible:ring-[#0284C7]/35`}
                        >
                          {acceptedLegalTerms && <Check className="h-3.5 w-3.5 stroke-[3]" />}
                        </span>
                      </label>
                      <span className="text-[12.5px] leading-snug text-neutral-700">
                        <label htmlFor="login-legal-consent" className="cursor-pointer">
                          {t('auth.legalConsent.prefix')}{' '}
                        </label>
                        <button
                          type="button"
                          onClick={() => setLegalDocOpen('terms')}
                          className="font-semibold text-[#0284C7] underline underline-offset-2 hover:text-[#0369A1]"
                        >
                          {t('auth.legalConsent.termsLink')}
                        </button>{' '}
                        <label htmlFor="login-legal-consent" className="cursor-pointer">
                          {t('auth.legalConsent.conjunction')}{' '}
                        </label>
                        <button
                          type="button"
                          onClick={() => setLegalDocOpen('privacy')}
                          className="font-semibold text-[#0284C7] underline underline-offset-2 hover:text-[#0369A1]"
                        >
                          {t('auth.legalConsent.privacyLink')}
                        </button>
                      </span>
                    </div>
                    {fieldErrors.terms && (
                      <p className="mt-1 pl-[28px] text-[11px] font-medium text-rose-600">
                        {fieldErrors.terms}
                      </p>
                    )}
                  </div>

                  {turnstileConfigLoading && (
                    <p role="status" className="text-xs leading-relaxed text-neutral-500" data-turnstile-config="loading">
                      {securityCopy.configLoading}
                    </p>
                  )}
                  {turnstileConfigError && (
                    <div role="alert" className="rounded-2xl border border-amber-200 bg-amber-50 p-3 text-xs leading-relaxed text-amber-950" data-turnstile-config="error">
                      <p>{securityCopy.configError}</p>
                      <button type="button" onClick={() => refreshTurnstileConfig()}
                        className="mt-2 inline-flex min-h-11 items-center rounded-full border border-amber-300 bg-white px-4 font-semibold text-[#16422C]">
                        {securityCopy.retry}
                      </button>
                    </div>
                  )}
                  {turnstileRequired && turnstileConfig?.siteKey && (
                    <TurnstileChallenge siteKey={turnstileConfig.siteKey} action={turnstileAction}
                      onToken={handleTurnstileToken} resetKey={turnstileResetKey} disabled={submitting || googleBusy} />
                  )}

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
                    disabled={submitting || googleBusy || passwordSecurityBlocked}
                    className="mt-1"
                  >
                    {submitting
                      ? t('auth.submitting')
                      : googleBusy
                        ? t('auth.googleCompleting')
                        : authTab === 'LOGIN'
                          ? t('auth.submitLogin')
                          : t('auth.submitRegister')}
                  </ActionButton>

                  {googleEnabled && (
                    <div className="pt-2 space-y-3">
                      <div className="relative flex items-center justify-center">
                        <div className="absolute inset-x-0 top-1/2 border-t border-neutral-200" />
                        <span className="relative bg-white px-3 text-[11px] font-medium text-neutral-400 whitespace-nowrap">
                          {t('auth.orContinueWith')}
                        </span>
                      </div>

                      <button
                        type="button"
                        disabled={submitting || googleBusy}
                        onClick={() => void handleGoogleLogin()}
                        className="fairway-interactive flex w-full items-center justify-center gap-2.5 rounded-full border border-neutral-200 bg-white px-4 py-2.5 text-sm font-semibold text-[#0F172A] shadow-xs transition hover:border-neutral-300 hover:bg-[#F8FAFC] disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        <svg aria-hidden="true" viewBox="0 0 24 24" className="h-4 w-4 shrink-0">
                          <path
                            fill="#4285F4"
                            d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
                          />
                          <path
                            fill="#34A853"
                            d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
                          />
                          <path
                            fill="#FBBC05"
                            d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
                          />
                          <path
                            fill="#EA4335"
                            d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
                          />
                        </svg>
                        <span>{googleBusy ? t('auth.googleRedirecting') : t('auth.continueWithGoogle')}</span>
                      </button>
                    </div>
                  )}
                </form>
                )}
              </>
            )}
          </div>
        </motion.div>
      </main>
      <LegalPolicyModal
        open={legalDocOpen !== null}
        activeDoc={legalDocOpen ?? 'terms'}
        onSelectDoc={setLegalDocOpen}
        onClose={() => setLegalDocOpen(null)}
        onAccept={() => {
          setAcceptedLegalTerms(true);
          clearFieldError('terms');
          setAlertError((prev) =>
            prev?.kind === 'warning' && prev.message === t('auth.validation.termsRequired')
              ? null
              : prev
          );
        }}
      />
    </div>
  );
};

