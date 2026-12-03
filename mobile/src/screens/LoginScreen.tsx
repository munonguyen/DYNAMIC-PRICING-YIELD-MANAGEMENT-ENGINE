import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Linking,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useTranslation } from 'react-i18next';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { AuthSession, RoleCode } from '@/types/domain';
import { mobileApiClient, resolveMediaUrl } from '@/services/apiClient';
import { AmbientVideoBox } from '@/components/common/AmbientVideoBox';
import { ArenaPulseLogo } from '@/components/common/ArenaPulseLogo';
import { FadeSlideIn, triggerHaptic } from '@/components/common/MotionPrimitives';
import { COLORS, RADII, SHADOWS, SPACING } from '@/theme';
import { PrimaryButton } from '@/components/common/PrimaryButton';
import { LanguageSwitcher } from '@/components/common/LanguageSwitcher';
import {
  formatMobileErrorTitle,
  localizeMobileError,
  MobileApiError,
} from '@/utils/errorMessages';
import { validateMobileAuthForm } from '@/utils/formValidators';
import { RegistrationEmailVerification } from '@/components/auth/RegistrationEmailVerification';
import { PasswordResetForm } from '@/components/auth/PasswordResetForm';
import { LegalPolicyModal, type LegalDocTab } from '@/components/auth/LegalPolicyModal';

interface LoginScreenProps {
  onAuthenticated: (session: AuthSession, preferredRole?: RoleCode) => Promise<void> | void;
  onBack: () => void;
}

const ROLE_HINTS: { role: RoleCode; sampleUsername: string }[] = [
  { role: 'USER', sampleUsername: 'khach.thuesan' },
  { role: 'MANAGER', sampleUsername: 'chusan.bachkhoa' },
  { role: 'STAFF', sampleUsername: 'nhanvien.san01' },
  { role: 'ACCOUNTANT', sampleUsername: 'ketoan.san' },
  { role: 'MODERATOR', sampleUsername: 'kiemduyet.vien' },
  { role: 'ADMIN', sampleUsername: 'admin.arenapulse' },
];

export const LoginScreen: React.FC<LoginScreenProps> = ({ onAuthenticated, onBack }) => {
  const { t } = useTranslation();
  const [verificationCredentials, setVerificationCredentials] = useState<{ username: string; password: string } | null>(null);
  const [passwordResetOpen, setPasswordResetOpen] = useState(false);

  const [mode, setMode] = useState<'LOGIN' | 'REGISTER'>('LOGIN');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [email, setEmail] = useState('');
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [phone, setPhone] = useState('');
  const [acceptedLegalTerms, setAcceptedLegalTerms] = useState(false);
  const [legalDocOpen, setLegalDocOpen] = useState<LegalDocTab | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<{ title: string; message: string } | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  const [googleEnabled, setGoogleEnabled] = useState(false);
  const [googleBusy, setGoogleBusy] = useState(false);
  const googleProof = useRef<string | null>(null);

  useEffect(() => {
    let mounted = true;
    void mobileApiClient
      .googleSignInStatus()
      .then((result) => {
        if (mounted) setGoogleEnabled(result.enabled);
      })
      .catch(() => {});
    return () => {
      mounted = false;
    };
  }, []);

  useEffect(() => {
    const listener = Linking.addEventListener('url', ({ url }) => {
      const callbackPrefix =
        Platform.OS === 'android'
          ? 'https://arenapulse.online/auth/google/mobile.html#'
          : 'arenapulse://oauth/google?';
      if (!url.startsWith(callbackPrefix)) return;
      const result = /^(?:googleTicket=([A-Za-z0-9_-]{43})|googleError=1)$/.exec(
        url.slice(callbackPrefix.length)
      );
      if (!result) return;
      const proof = googleProof.current;
      googleProof.current = null;
      if (!proof || !result[1]) {
        setError({
          title: t('auth.googleTitle'),
          message: t('auth.googleIncomplete'),
        });
        return;
      }
      setGoogleBusy(true);
      void mobileApiClient
        .completeGoogleSignIn(result[1], proof)
        .then((auth) => onAuthenticated(auth, 'USER'))
        .catch((err) => {
          setError({
            title: t('auth.googleTitle'),
            message: err instanceof Error ? err.message : t('auth.googleFailed'),
          });
        })
        .finally(() => setGoogleBusy(false));
    });
    return () => listener.remove();
  }, [onAuthenticated, t]);

  const startGoogle = async () => {
    if (!acceptedLegalTerms) {
      const termsMsg = t('auth.validation.termsRequired');
      setFieldErrors((prev) => ({ ...prev, terms: termsMsg }));
      setError({
        title: t('notices.alertTitles.authFailed'),
        message: termsMsg,
      });
      return;
    }
    setError(null);
    setGoogleBusy(true);
    try {
      const started = await mobileApiClient.startGoogleSignIn();
      googleProof.current = started.proof;
      await Linking.openURL(started.authorizationUrl);
    } catch (err) {
      googleProof.current = null;
      setError({
        title: t('auth.googleTitle'),
        message: err instanceof Error ? err.message : t('auth.googleOpenFailed'),
      });
    } finally {
      setGoogleBusy(false);
    }
  };

  const clearFieldError = (...keys: string[]) => {
    setFieldErrors((prev) => {
      if (!keys.some((k) => k in prev)) return prev;
      const next = { ...prev };
      keys.forEach((k) => delete next[k]);
      return next;
    });
  };

  const handleSubmit = async () => {
    setError(null);
    const cleanUser = username.trim();
    const cleanEmail = email.trim();
    const cleanFirst = firstName.trim();
    const cleanLast = lastName.trim();
    const cleanPhone = phone.trim();
    const validation = validateMobileAuthForm({
      mode,
      username: cleanUser,
      password,
      firstName: cleanFirst,
      lastName: cleanLast,
      email: cleanEmail,
      phone: cleanPhone,
      acceptedTerms: acceptedLegalTerms,
    });

    if (!validation.valid) {
      setFieldErrors(validation.fieldErrors);
      setError({
        title: t('notices.alertTitles.authFailed'),
        message: validation.summaryError ?? t('auth.validation.fallbackError'),
      });
      return;
    }

    setFieldErrors({});
    setLoading(true);
    try {
      let auth: AuthSession;
      if (mode === 'REGISTER') {
        const registration = await mobileApiClient.register({
          username: cleanUser,
          password,
          email: cleanEmail,
          firstName: cleanFirst,
          lastName: cleanLast,
          phone: cleanPhone || undefined,
        });
        if ('status' in registration && registration.status === 'PENDING_VERIFICATION') {
          setVerificationCredentials({ username: cleanUser, password });
          return;
        }
        auth = registration as AuthSession;
      } else {
        auth = await mobileApiClient.login(cleanUser, password);
      }
      await onAuthenticated(auth, auth.roles?.[0]?.roleCode ?? 'USER');
    } catch (err) {
      if (err instanceof MobileApiError && err.code === 'AUTH_EMAIL_VERIFICATION_REQUIRED') {
        setVerificationCredentials({ username: cleanUser, password });
        return;
      }
      if (err instanceof MobileApiError && err.fieldErrors) {
        setFieldErrors(err.fieldErrors);
      }
      setError({
        title: formatMobileErrorTitle(err),
        message:
          err instanceof Error
            ? localizeMobileError(
                err.message,
                err instanceof MobileApiError ? err.status : undefined,
                err instanceof MobileApiError ? err.code : undefined
              )
            : t('auth.validation.fallbackError'),
      });
    } finally {
      setLoading(false);
    }
  };

  if (verificationCredentials) return <SafeAreaView style={[styles.root, { justifyContent: 'center', padding: 20 }]}>
    <RegistrationEmailVerification {...verificationCredentials}
      onAuthenticated={auth => onAuthenticated(auth, auth.roles?.[0]?.roleCode ?? 'USER')}
      onCancel={() => { setVerificationCredentials(null); setMode('LOGIN'); setPassword(''); }} />
  </SafeAreaView>;

  return (
    <View style={styles.root}>
      {/* Full-Screen Live Ambient Sports Video Background (like Web LoginPage) */}
      <AmbientVideoBox
        mp4Uri={resolveMediaUrl('/videos/login-ambient.mp4')}
        posterUri={resolveMediaUrl('/videos/login-poster.jpg')}
        style={styles.bgVideoLayer}
      >
        <LinearGradient
          colors={['rgba(6,23,16,0.78)', 'rgba(10,36,25,0.58)', 'rgba(7,21,34,0.88)']}
          locations={[0, 0.45, 1]}
          style={StyleSheet.absoluteFill}
        />
      </AmbientVideoBox>

      <SafeAreaView style={styles.foregroundSafe} edges={['top', 'bottom']}>
        {/* Top Floating Bar */}
        <View style={styles.topOverlayBar}>
          <ArenaPulseLogo variant="light" size="sm" showDomain />

          <View style={styles.topRightActions}>
            <LanguageSwitcher />
            <Pressable
              onPress={onBack}
              style={({ pressed }) => [styles.glassCloseBtn, pressed && { opacity: 0.75 }]}
              hitSlop={8}
            >
              <Ionicons name="close" size={18} color={COLORS.white} />
            </Pressable>
          </View>
        </View>

        <KeyboardAvoidingView
          style={{ flex: 1 }}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          <ScrollView
            contentContainerStyle={styles.scrollContent}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            <FadeSlideIn delay={40}>
              <View style={styles.glassAuthCard}>
                {passwordResetOpen ? (
                  <PasswordResetForm onBack={() => { setPasswordResetOpen(false); setMode('LOGIN'); setPassword(''); }} />
                ) : <>
                {/* Header Summary */}
                <View style={styles.cardHeader}>
                  <Text style={styles.cardTitle}>
                    {mode === 'LOGIN' ? t('auth.loginTitle') : t('auth.registerTitle')}
                  </Text>
                  <Text style={styles.cardSub}>
                    {t('auth.cardSub')}
                  </Text>
                </View>

                {/* Segmented Mode Control */}
                <View style={styles.modeTabs}>
                  <Pressable
                    onPress={() => {
                      triggerHaptic('selection');
                      setMode('LOGIN');
                      setError(null);
                      setFieldErrors({});
                    }}
                    style={[styles.modeTab, mode === 'LOGIN' && styles.modeTabActive]}
                  >
                    <Text style={[styles.modeTabText, mode === 'LOGIN' && styles.modeTabTextActive]}>
                      {t('auth.loginTab')}
                    </Text>
                  </Pressable>
                  <Pressable
                    onPress={() => {
                      triggerHaptic('selection');
                      setMode('REGISTER');
                      setError(null);
                      setFieldErrors({});
                    }}
                    style={[styles.modeTab, mode === 'REGISTER' && styles.modeTabActive]}
                  >
                    <Text
                      style={[
                        styles.modeTabText,
                        mode === 'REGISTER' && styles.modeTabTextActive,
                      ]}
                    >
                      {t('auth.registerTab')}
                    </Text>
                  </Pressable>
                </View>

                {mode === 'REGISTER' ? (
                  <>
                    <View style={styles.row2}>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.label}>{t('auth.lastName')}</Text>
                        <TextInput
                          value={lastName}
                          onChangeText={(v) => {
                            setLastName(v);
                            clearFieldError('lastName');
                          }}
                          placeholder={t('auth.lastNamePlaceholder')}
                          placeholderTextColor={COLORS.subtleText}
                          style={[styles.input, fieldErrors.lastName ? styles.inputError : null]}
                        />
                        {fieldErrors.lastName ? (
                          <Text style={styles.fieldError}>{fieldErrors.lastName}</Text>
                        ) : null}
                      </View>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.label}>{t('auth.firstName')}</Text>
                        <TextInput
                          value={firstName}
                          onChangeText={(v) => {
                            setFirstName(v);
                            clearFieldError('firstName');
                          }}
                          placeholder={t('auth.firstNamePlaceholder')}
                          placeholderTextColor={COLORS.subtleText}
                          style={[styles.input, fieldErrors.firstName ? styles.inputError : null]}
                        />
                        {fieldErrors.firstName ? (
                          <Text style={styles.fieldError}>{fieldErrors.firstName}</Text>
                        ) : null}
                      </View>
                    </View>

                    <Text style={styles.label}>{t('auth.email')}</Text>
                    <TextInput
                      value={email}
                      onChangeText={(v) => {
                        setEmail(v);
                        clearFieldError('email');
                      }}
                      placeholder={t('auth.emailPlaceholder')}
                      placeholderTextColor={COLORS.subtleText}
                      keyboardType="email-address"
                      autoCapitalize="none"
                      style={[styles.input, fieldErrors.email ? styles.inputError : null]}
                    />
                    {fieldErrors.email ? (
                      <Text style={styles.fieldError}>{fieldErrors.email}</Text>
                    ) : null}

                    <Text style={styles.label}>{t('auth.phone')}</Text>
                    <TextInput
                      value={phone}
                      onChangeText={(v) => {
                        setPhone(v);
                        clearFieldError('phone');
                      }}
                      placeholder={t('auth.phonePlaceholder')}
                      placeholderTextColor={COLORS.subtleText}
                      keyboardType="phone-pad"
                      style={[styles.input, fieldErrors.phone ? styles.inputError : null]}
                    />
                    {fieldErrors.phone ? (
                      <Text style={styles.fieldError}>{fieldErrors.phone}</Text>
                    ) : null}
                  </>
                ) : null}

                <Text style={styles.label}>{t('auth.username')}</Text>
                <View style={[styles.inputRow, fieldErrors.username ? styles.inputError : null]}>
                  <Ionicons name="person-outline" size={16} color={COLORS.muted} />
                  <TextInput
                    value={username}
                    onChangeText={(v) => {
                      setUsername(v);
                      clearFieldError('username');
                    }}
                    placeholder={t('auth.usernamePlaceholder')}
                    placeholderTextColor={COLORS.subtleText}
                    autoCapitalize="none"
                    autoCorrect={false}
                    style={styles.inputBare}
                  />
                </View>
                {fieldErrors.username ? (
                  <Text style={styles.fieldError}>{fieldErrors.username}</Text>
                ) : null}

                <Text style={styles.label}>{t('auth.password')}</Text>
                <View style={[styles.inputRow, fieldErrors.password ? styles.inputError : null]}>
                  <Ionicons name="lock-closed-outline" size={16} color={COLORS.muted} />
                  <TextInput
                    value={password}
                    onChangeText={(v) => {
                      setPassword(v);
                      clearFieldError('password');
                    }}
                    placeholder={
                      mode === 'REGISTER'
                        ? t('auth.passwordRegisterPlaceholder')
                        : t('auth.passwordPlaceholder')
                    }
                    placeholderTextColor={COLORS.subtleText}
                    secureTextEntry={!showPassword}
                    style={styles.inputBare}
                  />
                  <Pressable onPress={() => setShowPassword((v) => !v)} hitSlop={8}>
                    <Ionicons
                      name={showPassword ? 'eye-off-outline' : 'eye-outline'}
                      size={18}
                      color={COLORS.muted}
                    />
                  </Pressable>
                </View>
                {fieldErrors.password ? (
                  <Text style={styles.fieldError}>{fieldErrors.password}</Text>
                ) : null}

                {mode === 'LOGIN' ? (
                  <Pressable accessibilityRole="button" onPress={() => { setPasswordResetOpen(true); setError(null); }}
                    style={({ pressed }) => [styles.forgotPasswordButton, pressed && { opacity: 0.7 }]}>
                    <Text style={styles.forgotPasswordText}>{t('auth.forgotPassword')}</Text>
                  </Pressable>
                ) : null}

                <View style={styles.legalConsentBlock}>
                  <View style={styles.legalConsentRow}>
                    <Pressable
                      accessibilityRole="checkbox"
                      accessibilityState={{ checked: acceptedLegalTerms }}
                      onPress={() => {
                        triggerHaptic('selection');
                        setAcceptedLegalTerms((prev) => !prev);
                        clearFieldError('terms');
                      }}
                      hitSlop={6}
                      style={[
                        styles.legalCheckbox,
                        acceptedLegalTerms && styles.legalCheckboxChecked,
                        !acceptedLegalTerms && fieldErrors.terms ? styles.legalCheckboxError : null,
                      ]}
                    >
                      {acceptedLegalTerms ? (
                        <Ionicons name="checkmark" size={13} color={COLORS.white} />
                      ) : null}
                    </Pressable>
                    <Text style={styles.legalConsentText}>
                      <Text
                        onPress={() => {
                          triggerHaptic('selection');
                          setAcceptedLegalTerms((prev) => !prev);
                          clearFieldError('terms');
                        }}
                      >
                        {t('auth.legalConsent.prefix')}{' '}
                      </Text>
                      <Text
                        style={styles.legalConsentLink}
                        onPress={() => setLegalDocOpen('terms')}
                      >
                        {t('auth.legalConsent.termsLink')}
                      </Text>
                      <Text
                        onPress={() => {
                          triggerHaptic('selection');
                          setAcceptedLegalTerms((prev) => !prev);
                          clearFieldError('terms');
                        }}
                      >
                        {' '}{t('auth.legalConsent.conjunction')}{' '}
                      </Text>
                      <Text
                        style={styles.legalConsentLink}
                        onPress={() => setLegalDocOpen('privacy')}
                      >
                        {t('auth.legalConsent.privacyLink')}
                      </Text>
                    </Text>
                  </View>
                  {fieldErrors.terms ? (
                    <Text style={[styles.fieldError, { paddingLeft: 28 }]}>{fieldErrors.terms}</Text>
                  ) : null}
                </View>

                {error ? (
                  <View style={styles.errorBox}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
                      <Ionicons name="alert-circle" size={15} color={COLORS.danger} />
                      <Text style={styles.errorTitle}>{error.title}</Text>
                    </View>
                    <Text style={styles.errorText}>{error.message}</Text>
                  </View>
                ) : null}

                <View style={{ marginTop: 6, gap: SPACING.sm + 2 }}>
                  <PrimaryButton
                    label={
                      loading
                        ? t('auth.submitting')
                        : mode === 'LOGIN'
                          ? t('auth.submitLogin')
                          : t('auth.submitRegister')
                    }
                    icon="log-in-outline"
                    onPress={() => void handleSubmit()}
                    variant="forest"
                    disabled={loading || googleBusy}
                  />

                  {googleEnabled ? (
                    <>
                      <View style={styles.dividerRow}>
                        <View style={styles.dividerLine} />
                        <Text style={styles.dividerText}>{t('auth.orDivider')}</Text>
                        <View style={styles.dividerLine} />
                      </View>

                      <Pressable
                        accessibilityRole="button"
                        disabled={loading || googleBusy}
                        onPress={() => void startGoogle()}
                        style={({ pressed }) => [
                          styles.googleButton,
                          (loading || googleBusy) && styles.googleDisabled,
                          pressed && { opacity: 0.85 },
                        ]}
                      >
                        <Ionicons name="logo-google" size={17} color="#EA4335" />
                        <Text style={styles.googleLabel}>
                          {t('auth.continueWithGoogle')}
                        </Text>
                      </Pressable>
                    </>
                  ) : null}
                </View>

                <Pressable
                  accessibilityRole="link"
                  style={styles.privacyLink}
                  onPress={() =>
                    void Linking.openURL('https://arenapulse.online/privacy-policy.html')
                  }
                >
                  <Ionicons name="shield-checkmark-outline" size={14} color={COLORS.forest} />
                  <Text style={styles.privacyLinkText}>
                    {t('auth.privacyPolicy')}
                  </Text>
                </Pressable>

                {loading ? <ActivityIndicator color={COLORS.forest} /> : null}
                </>}
              </View>
            </FadeSlideIn>

            {mode === 'LOGIN' && !passwordResetOpen ? (
              <FadeSlideIn delay={110}>
                <View style={styles.hintsCard}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                    <Ionicons name="sparkles-outline" size={14} color={COLORS.mint} />
                    <Text style={styles.hintTitle}>{t('auth.hintsTitle')}</Text>
                  </View>
                  <View style={styles.hintWrap}>
                    {ROLE_HINTS.map((item) => (
                      <Pressable
                        key={item.role}
                        onPress={() => {
                          triggerHaptic('selection');
                          setUsername(item.sampleUsername);
                        }}
                        style={({ pressed }) => [styles.hintChip, pressed && { opacity: 0.78 }]}
                      >
                        <Text style={styles.hintChipRole}>
                          {item.role} · {t(`auth.roles.${item.role}`)}
                        </Text>
                        <Text style={styles.hintChipUser}>{item.sampleUsername}</Text>
                      </Pressable>
                    ))}
                  </View>
                </View>
              </FadeSlideIn>
            ) : null}
          </ScrollView>
        </KeyboardAvoidingView>
      </SafeAreaView>
      <LegalPolicyModal
        visible={legalDocOpen !== null}
        activeDoc={legalDocOpen ?? 'terms'}
        onSelectDoc={setLegalDocOpen}
        onClose={() => setLegalDocOpen(null)}
        onAccept={() => {
          setAcceptedLegalTerms(true);
          clearFieldError('terms');
          setError((prev) =>
            prev?.message === t('auth.validation.termsRequired') ? null : prev
          );
        }}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: '#061710',
  },
  bgVideoLayer: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
  },
  foregroundSafe: {
    flex: 1,
  },
  topOverlayBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: SPACING.lg,
    paddingVertical: SPACING.sm + 2,
  },
  topRightActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
  },
  glassCloseBtn: {
    width: 36,
    height: 36,
    borderRadius: RADII.pill,
    backgroundColor: 'rgba(255, 255, 255, 0.16)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.28)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  scrollContent: {
    flexGrow: 1,
    justifyContent: 'center',
    paddingHorizontal: SPACING.lg,
    paddingTop: SPACING.md,
    paddingBottom: 32,
    gap: SPACING.md + 2,
  },
  glassAuthCard: {
    backgroundColor: 'rgba(255, 255, 255, 0.96)',
    borderRadius: 28,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.45)',
    padding: SPACING.xl,
    gap: SPACING.sm + 1,
    ...(SHADOWS.card as object),
  },
  cardHeader: {
    gap: 4,
    marginBottom: 4,
  },
  cardTitle: {
    fontSize: 21,
    fontWeight: '800',
    color: COLORS.ink,
    letterSpacing: -0.4,
  },
  cardSub: {
    fontSize: 12,
    color: COLORS.muted,
    lineHeight: 17,
  },
  modeTabs: {
    flexDirection: 'row',
    backgroundColor: COLORS.surfaceSoft,
    borderRadius: RADII.pill,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 4,
    gap: 4,
    marginBottom: 4,
  },
  modeTab: {
    flex: 1,
    paddingVertical: 9,
    borderRadius: RADII.pill,
    alignItems: 'center',
  },
  modeTabActive: { backgroundColor: COLORS.forest },
  modeTabText: { fontSize: 13, fontWeight: '700', color: COLORS.muted },
  modeTabTextActive: { color: COLORS.mint, fontWeight: '800' },
  row2: { flexDirection: 'row', gap: SPACING.sm },
  label: { fontSize: 12, fontWeight: '700', color: COLORS.bodyInk, marginTop: 4 },
  input: {
    backgroundColor: COLORS.surfaceSoft,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADII.md,
    paddingHorizontal: SPACING.md,
    height: 45,
    fontSize: 13.5,
    color: COLORS.ink,
  },
  inputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    backgroundColor: COLORS.surfaceSoft,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADII.md,
    paddingHorizontal: SPACING.md,
    height: 45,
  },
  inputBare: {
    flex: 1,
    fontSize: 13.5,
    color: COLORS.ink,
    paddingVertical: 0,
  },
  inputError: {
    borderColor: COLORS.danger,
    backgroundColor: COLORS.dangerBg,
  },
  fieldError: {
    fontSize: 11.5,
    color: COLORS.danger,
    fontWeight: '600',
    marginTop: 2,
  },
  forgotPasswordButton: { alignSelf: 'flex-end', paddingVertical: 4, paddingHorizontal: 2 },
  forgotPasswordText: { color: COLORS.sky, fontSize: 12, fontWeight: '700', textDecorationLine: 'underline' },
  legalConsentBlock: { marginTop: 2, gap: 3 },
  legalConsentRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 9 },
  legalCheckbox: {
    width: 19,
    height: 19,
    marginTop: 1,
    borderRadius: 5,
    borderWidth: 1.5,
    borderColor: '#CBD5E1',
    backgroundColor: COLORS.white,
    alignItems: 'center',
    justifyContent: 'center',
  },
  legalCheckboxChecked: {
    borderColor: '#0284C7',
    backgroundColor: '#0284C7',
  },
  legalCheckboxError: {
    borderColor: COLORS.danger,
    backgroundColor: COLORS.dangerBg,
  },
  legalConsentText: {
    flex: 1,
    fontSize: 12.5,
    lineHeight: 18,
    color: COLORS.bodyInk,
  },
  legalConsentLink: {
    color: '#0284C7',
    fontWeight: '700',
    textDecorationLine: 'underline',
  },
  errorBox: {
    backgroundColor: COLORS.dangerBg,
    borderWidth: 1,
    borderColor: '#FECACA',
    borderRadius: RADII.md,
    padding: SPACING.md,
    gap: 4,
  },
  errorTitle: { fontSize: 12.5, color: COLORS.danger, fontWeight: '800' },
  errorText: { fontSize: 12.5, color: COLORS.danger, fontWeight: '500', lineHeight: 18 },
  dividerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    paddingVertical: 2,
  },
  dividerLine: {
    flex: 1,
    height: StyleSheet.hairlineWidth,
    backgroundColor: COLORS.border,
  },
  dividerText: {
    fontSize: 10.5,
    fontWeight: '800',
    color: COLORS.subtleText,
    letterSpacing: 0.6,
  },
  googleButton: {
    minHeight: 46,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.white,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    borderRadius: RADII.pill,
    paddingHorizontal: 16,
  },
  googleDisabled: { opacity: 0.5 },
  googleLabel: { color: COLORS.ink, fontSize: 13.5, fontWeight: '700' },
  privacyLink: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingTop: 6,
    alignSelf: 'center',
  },
  privacyLinkText: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.forest,
    textDecorationLine: 'underline',
  },
  hintsCard: {
    backgroundColor: 'rgba(9, 28, 19, 0.78)',
    borderRadius: RADII.xl,
    borderWidth: 1,
    borderColor: 'rgba(231, 247, 212, 0.2)',
    padding: SPACING.md + 2,
    gap: SPACING.sm,
  },
  hintTitle: { fontSize: 12, fontWeight: '700', color: COLORS.white },
  hintWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.xs + 2 },
  hintChip: {
    borderRadius: RADII.md,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.16)',
    backgroundColor: 'rgba(255, 255, 255, 0.1)',
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  hintChipRole: { fontSize: 10, fontWeight: '800', color: COLORS.mint },
  hintChipUser: { fontSize: 11.5, fontWeight: '600', color: COLORS.white },
});
