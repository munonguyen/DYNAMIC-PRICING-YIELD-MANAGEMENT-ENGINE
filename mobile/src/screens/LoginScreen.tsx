import React, { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ActivityIndicator,
  Image,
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
import { SafeAreaView } from 'react-native-safe-area-context';
import type { AuthSession, RoleCode } from '@/types/domain';
import { API_BASE_URL, mobileApiClient } from '@/services/apiClient';
import { COLORS, RADII, SPACING, TYPOGRAPHY } from '@/theme';
import { PrimaryButton } from '@/components/common/PrimaryButton';
import { LanguageSwitcher } from '@/components/common/LanguageSwitcher';
import { formatMobileErrorTitle, localizeMobileError, MobileApiError } from '@/utils/errorMessages';
import { validateMobileAuthForm } from '@/utils/formValidators';

interface LoginScreenProps {
  onAuthenticated: (session: AuthSession, preferredRole?: RoleCode) => Promise<void> | void;
  onBack: () => void;
}

const ROLE_HINTS: { role: RoleCode; label: string; sampleUsername: string }[] = [
  { role: 'USER', label: 'Khách thuê sân', sampleUsername: 'khach.thuesan' },
  { role: 'MANAGER', label: 'Chủ sân', sampleUsername: 'chusan.bachkhoa' },
  { role: 'STAFF', label: 'Nhân viên quầy', sampleUsername: 'nhanvien.san01' },
  { role: 'ACCOUNTANT', label: 'Kế toán sàn', sampleUsername: 'ketoan.san' },
  { role: 'ADMIN', label: 'Quản trị sàn', sampleUsername: 'admin.arenapulse' },
];

export const LoginScreen: React.FC<LoginScreenProps> = ({ onAuthenticated, onBack }) => {
  const { t } = useTranslation();
  const [mode, setMode] = useState<'LOGIN' | 'REGISTER'>('LOGIN');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [email, setEmail] = useState('');
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [phone, setPhone] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<{ title: string; message: string } | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  const [googleEnabled, setGoogleEnabled] = useState(false);
  const [googleBusy, setGoogleBusy] = useState(false);
  const googleProof = useRef<string | null>(null);

  useEffect(() => {
    let mounted = true;
    void mobileApiClient.googleSignInStatus().then(result => {
      if (mounted) setGoogleEnabled(result.enabled);
    }).catch(() => {});
    return () => { mounted = false; };
  }, []);

  useEffect(() => {
    const listener = Linking.addEventListener('url', ({ url }) => {
      const callbackPrefix = Platform.OS === 'android'
        ? 'https://arenapulse.online/auth/google/mobile.html#'
        : 'arenapulse://oauth/google?';
      if (!url.startsWith(callbackPrefix)) return;
      const result = /^(?:googleTicket=([A-Za-z0-9_-]{43})|googleError=1)$/.exec(url.slice(callbackPrefix.length));
      if (!result) return;
      const proof = googleProof.current;
      googleProof.current = null;
      if (!proof || !result[1]) {
        setError({ title: 'Google Sign-In', message: 'Phiên đăng nhập Google chưa hoàn tất. Vui lòng thử lại.' });
        return;
      }
      setGoogleBusy(true);
      void mobileApiClient.completeGoogleSignIn(result[1], proof).then(auth => {
        return onAuthenticated(auth, 'USER');
      }).catch(err => {
        setError({ title: 'Google Sign-In', message: err instanceof Error ? err.message : 'Chưa thể đăng nhập Google.' });
      }).finally(() => setGoogleBusy(false));
    });
    return () => listener.remove();
  }, [onAuthenticated]);

  const startGoogle = async () => {
    setError(null);
    setGoogleBusy(true);
    try {
      const started = await mobileApiClient.startGoogleSignIn();
      googleProof.current = started.proof;
      await Linking.openURL(started.authorizationUrl);
    } catch (err) {
      googleProof.current = null;
      setError({ title: 'Google Sign-In', message: err instanceof Error ? err.message : 'Chưa thể mở đăng nhập Google.' });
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
        auth = await mobileApiClient.register({
          username: cleanUser,
          password,
          email: cleanEmail,
          firstName: cleanFirst,
          lastName: cleanLast,
          phone: cleanPhone || undefined,
        });
      } else {
        auth = await mobileApiClient.login(cleanUser, password);
      }
      await onAuthenticated(auth, auth.roles?.[0]?.roleCode ?? 'USER');
    } catch (err) {
      if (err instanceof MobileApiError && err.fieldErrors) {
        setFieldErrors(err.fieldErrors);
      }
      setError({
        title: formatMobileErrorTitle(err),
        message:
          err instanceof Error
            ? localizeMobileError(err.message, err instanceof MobileApiError ? err.status : undefined, err instanceof MobileApiError ? err.code : undefined)
            : t('auth.validation.fallbackError'),
      });
    } finally {
      setLoading(false);
    }
  };

  return (
    <SafeAreaView style={styles.root} edges={['top', 'bottom']}>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <View style={styles.topBar}>
          <Pressable onPress={onBack}>
            <Text style={styles.backText}>← {t('common.back')}</Text>
          </Pressable>
          <Text style={styles.topTitle}>{t('auth.topTitle')}</Text>
          <LanguageSwitcher />
        </View>

        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <View style={styles.modeTabs}>
            <Pressable
              onPress={() => {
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
                setMode('REGISTER');
                setError(null);
                setFieldErrors({});
              }}
              style={[styles.modeTab, mode === 'REGISTER' && styles.modeTabActive]}
            >
              <Text style={[styles.modeTabText, mode === 'REGISTER' && styles.modeTabTextActive]}>
                {t('auth.registerTab')}
              </Text>
            </Pressable>
          </View>

          <View style={styles.card}>
            <Text style={styles.cardTitle}>
              {mode === 'LOGIN' ? t('auth.loginTitle') : t('auth.registerTitle')}
            </Text>
            <Text style={styles.apiNote}>API: {API_BASE_URL}</Text>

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
                  keyboardType="phone-pad"
                  style={[styles.input, fieldErrors.phone ? styles.inputError : null]}
                />
                {fieldErrors.phone ? (
                  <Text style={styles.fieldError}>{fieldErrors.phone}</Text>
                ) : null}
              </>
            ) : null}

            <Text style={styles.label}>{t('auth.username')}</Text>
            <TextInput
              value={username}
              onChangeText={(v) => {
                setUsername(v);
                clearFieldError('username');
              }}
              placeholder={t('auth.usernamePlaceholder')}
              autoCapitalize="none"
              autoCorrect={false}
              style={[styles.input, fieldErrors.username ? styles.inputError : null]}
            />
            {fieldErrors.username ? (
              <Text style={styles.fieldError}>{fieldErrors.username}</Text>
            ) : null}

            <Text style={styles.label}>{t('auth.password')}</Text>
            <TextInput
              value={password}
              onChangeText={(v) => {
                setPassword(v);
                clearFieldError('password');
              }}
              placeholder={mode === 'REGISTER' ? t('auth.passwordRegisterPlaceholder') : t('auth.passwordPlaceholder')}
              secureTextEntry
              style={[styles.input, fieldErrors.password ? styles.inputError : null]}
            />
            {fieldErrors.password ? (
              <Text style={styles.fieldError}>{fieldErrors.password}</Text>
            ) : null}

            {error ? (
              <View style={styles.errorBox}>
                <Text style={styles.errorTitle}>{error.title}</Text>
                <Text style={styles.errorText}>{error.message}</Text>
              </View>
            ) : null}

            <PrimaryButton
              label={
                loading
                  ? t('auth.submitting')
                  : mode === 'LOGIN'
                    ? t('auth.submitLogin')
                    : t('auth.submitRegister')
              }
              onPress={() => void handleSubmit()}
              variant="forest"
              disabled={loading || googleBusy}
            />
            {googleEnabled && (
              <Pressable accessibilityRole="button" disabled={loading || googleBusy}
                onPress={() => void startGoogle()}
                style={[styles.googleButton, (loading || googleBusy) && styles.googleDisabled]}>
                <Image source={require('../../assets/google-g.png')} style={styles.googleLogo} />
                <Text style={styles.googleLabel}>Tiếp tục với Google</Text>
              </Pressable>
            )}
            <Pressable accessibilityRole="link" style={styles.privacyLink}
              onPress={() => void Linking.openURL('https://arenapulse.online/privacy-policy.html')}>
              <Text style={styles.privacyLinkText}>Chính sách quyền riêng tư</Text>
            </Pressable>

            {loading ? <ActivityIndicator color={COLORS.forest} /> : null}
          </View>

          {mode === 'LOGIN' ? (
            <View style={styles.card}>
              <Text style={styles.hintTitle}>{t('auth.hintsTitle')}</Text>
              <View style={styles.hintWrap}>
                {ROLE_HINTS.map((item) => (
                  <Pressable
                    key={item.role}
                    onPress={() => setUsername(item.sampleUsername)}
                    style={styles.hintChip}
                  >
                    <Text style={styles.hintChipRole}>{item.role} · {t(`auth.roles.${item.role}`)}</Text>
                    <Text style={styles.hintChipUser}>{item.sampleUsername}</Text>
                  </Pressable>
                ))}
              </View>
            </View>
          ) : null}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  privacyLink: { minHeight: 48, justifyContent: 'center', alignSelf: 'flex-start' },
  privacyLinkText: { color: COLORS.forest, textDecorationLine: 'underline' },
  googleButton: {
    minHeight: 46, borderWidth: 1, borderColor: '#747775', backgroundColor: '#ffffff',
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 12,
    borderRadius: 24, paddingHorizontal: 16, paddingVertical: 8,
  },
  googleDisabled: { opacity: 0.5 },
  googleLogo: { height: 18, width: 18 },
  googleLabel: { color: '#1f1f1f', fontSize: 14, fontWeight: '600', flexShrink: 1 },

  root: { flex: 1, backgroundColor: COLORS.canvas },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: COLORS.white,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
    paddingHorizontal: SPACING.lg,
    paddingVertical: SPACING.md,
  },
  backText: { fontSize: 13, fontWeight: '700', color: COLORS.ink },
  topTitle: { ...TYPOGRAPHY.sectionTitle, color: COLORS.ink },
  content: { padding: SPACING.lg, gap: SPACING.md },
  modeTabs: {
    flexDirection: 'row',
    backgroundColor: COLORS.white,
    borderRadius: RADII.pill,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 4,
    gap: 4,
  },
  modeTab: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: RADII.pill,
    alignItems: 'center',
  },
  modeTabActive: { backgroundColor: COLORS.forest },
  modeTabText: { fontSize: 13, fontWeight: '700', color: COLORS.muted },
  modeTabTextActive: { color: COLORS.mint },
  card: {
    backgroundColor: COLORS.white,
    borderRadius: RADII.xl,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: SPACING.lg,
    gap: SPACING.sm,
  },
  cardTitle: { ...TYPOGRAPHY.sectionTitle, color: COLORS.ink },
  apiNote: { fontSize: 11, color: COLORS.muted },
  row2: { flexDirection: 'row', gap: SPACING.sm },
  label: { fontSize: 12, fontWeight: '600', color: COLORS.ink, marginTop: 4 },
  input: {
    backgroundColor: COLORS.surfaceSoft,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADII.md,
    paddingHorizontal: SPACING.md,
    paddingVertical: 10,
    fontSize: 13.5,
    color: COLORS.ink,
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
  errorBox: {
    backgroundColor: COLORS.dangerBg,
    borderWidth: 1,
    borderColor: '#FECACA',
    borderRadius: RADII.md,
    padding: SPACING.md,
    gap: 3,
  },
  errorTitle: { fontSize: 12.5, color: COLORS.danger, fontWeight: '800' },
  errorText: { fontSize: 12.5, color: COLORS.danger, fontWeight: '500', lineHeight: 18 },
  hintTitle: { fontSize: 12, fontWeight: '700', color: COLORS.muted },
  hintWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.xs + 2 },
  hintChip: {
    borderRadius: RADII.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.surfaceSoft,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  hintChipRole: { fontSize: 10, fontWeight: '800', color: COLORS.forest },
  hintChipUser: { fontSize: 11.5, color: COLORS.ink },
});
