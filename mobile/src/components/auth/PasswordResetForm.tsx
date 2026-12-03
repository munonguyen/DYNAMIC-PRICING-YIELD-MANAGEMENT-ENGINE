import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import { mobileApiClient } from '@/services/apiClient';
import { COLORS, RADII, SPACING } from '@/theme';
import { PrimaryButton } from '@/components/common/PrimaryButton';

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
  const [now, setNow] = useState(Date.now());
  const [resendAt, setResendAt] = useState(0);
  const requestEpoch = useRef(0);

  const secondsLeft = challenge ? Math.max(0, Math.ceil((challenge.expiresAt - now) / 1000)) : 0;
  const resendSeconds = Math.max(0, Math.ceil((resendAt - now) / 1000));
  const expired = Boolean(challenge && secondsLeft === 0);

  useEffect(() => {
    if (!challenge && resendSeconds === 0) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [challenge, resendSeconds]);

  useEffect(() => () => { requestEpoch.current += 1; }, []);

  const requestCode = async () => {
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
      const response = await mobileApiClient.requestPasswordReset(normalized);
      if (requestEpoch.current !== epoch) return;
      const sentAt = Date.now();
      const duration = Math.max(0, Math.min(300, response.expiresInSeconds || 300));
      setNow(sentAt);
      setChallenge({ id: response.challengeId, expiresAt: sentAt + duration * 1000 });
      setResendAt(sentAt + 60_000);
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

  const completeReset = async () => {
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
      await mobileApiClient.completePasswordReset(challenge.id, otp, password);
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
    <View style={styles.card}>
      <View style={styles.headingRow}>
        <View style={styles.iconBubble}>
          <Ionicons name={complete ? 'checkmark-circle-outline' : 'key-outline'} size={20} color={COLORS.forest} />
        </View>
        <View style={styles.headingCopy}>
          <Text style={styles.title}>{complete ? t('auth.passwordReset.doneTitle') : t('auth.passwordReset.title')}</Text>
          <Text style={styles.body}>{complete ? t('auth.passwordReset.doneBody') : t('auth.passwordReset.body')}</Text>
        </View>
      </View>

      {!complete && !challenge ? (
        <View style={styles.fields}>
          <Text style={styles.label}>{t('auth.passwordReset.emailLabel')}</Text>
          <TextInput value={email} onChangeText={(value) => { setEmail(value); setError(''); }}
            placeholder={t('auth.emailPlaceholder')} placeholderTextColor={COLORS.subtleText}
            autoComplete="email" keyboardType="email-address" autoCapitalize="none" autoCorrect={false}
            maxLength={160} editable={!busy} accessibilityLabel={t('auth.passwordReset.emailLabel')}
            style={styles.input} />
          <PrimaryButton label={busy ? t('auth.passwordReset.sending') : t('auth.passwordReset.sendCode')}
            icon="mail-outline" onPress={() => void requestCode()} disabled={busy} />
        </View>
      ) : null}

      {!complete && challenge ? (
        <View style={styles.fields}>
          <Text style={styles.notice} accessibilityLiveRegion="polite">{t('auth.passwordReset.sentNotice')}</Text>
          <Pressable accessibilityRole="button" onPress={changeEmail} disabled={busy} style={styles.inlineButton}>
            <Text style={styles.inlineButtonText}>{t('auth.passwordReset.changeEmail')}</Text>
          </Pressable>
          <Text style={styles.label}>{t('auth.passwordReset.codeLabel')}</Text>
          <TextInput value={otp} onChangeText={(value) => { setOtp(value.replace(/\D/g, '').slice(0, 6)); setError(''); }}
            placeholder="••••••" placeholderTextColor={COLORS.subtleText} autoComplete="one-time-code"
            keyboardType="number-pad" maxLength={6} editable={!busy && !expired}
            accessibilityLabel={t('auth.passwordReset.codeLabel')} style={[styles.input, styles.codeInput]} />
          <View style={styles.timerRow}>
            <Text style={styles.timer}>{expired ? t('auth.passwordReset.expired') : t('auth.passwordReset.expiresIn', { time: `${Math.floor(secondsLeft / 60)}:${String(secondsLeft % 60).padStart(2, '0')}` })}</Text>
            <Pressable accessibilityRole="button" onPress={() => void requestCode()} disabled={busy || resendSeconds > 0}
              style={({ pressed }) => [styles.inlineButton, pressed && { opacity: 0.7 }, (busy || resendSeconds > 0) && styles.disabled]}>
              <Text style={styles.inlineButtonText}>{resendSeconds > 0 ? t('auth.passwordReset.resendIn', { seconds: resendSeconds }) : t('auth.passwordReset.resend')}</Text>
            </Pressable>
          </View>
          <Text style={styles.label}>{t('auth.passwordReset.newPassword')}</Text>
          <TextInput value={password} onChangeText={(value) => { setPassword(value); setError(''); }}
            secureTextEntry autoCapitalize="none" autoCorrect={false} autoComplete="new-password" maxLength={100} editable={!busy && !expired}
            accessibilityLabel={t('auth.passwordReset.newPassword')} style={styles.input} />
          <Text style={styles.label}>{t('auth.passwordReset.confirmPassword')}</Text>
          <TextInput value={confirmPassword} onChangeText={(value) => { setConfirmPassword(value); setError(''); }}
            secureTextEntry autoCapitalize="none" autoCorrect={false} autoComplete="new-password" maxLength={100} editable={!busy && !expired}
            accessibilityLabel={t('auth.passwordReset.confirmPassword')} style={styles.input} />
          <PrimaryButton label={busy ? t('auth.passwordReset.saving') : t('auth.passwordReset.submit')}
            icon="shield-checkmark-outline" onPress={() => void completeReset()}
            disabled={busy || expired || !/^\d{6}$/.test(otp) || password.length < 8 || !password.trim() || !confirmPassword} />
        </View>
      ) : null}

      {complete ? <Text style={styles.notice} accessibilityLiveRegion="polite">{t('auth.passwordReset.doneNotice')}</Text> : null}
      {error ? <Text style={styles.error} accessibilityRole="alert">{error}</Text> : null}
      {busy && <ActivityIndicator color={COLORS.forest} style={styles.spinner} />}
      <Pressable accessibilityRole="button" onPress={onBack} disabled={busy} style={styles.backButton}>
        <Text style={styles.backText}>{t('auth.passwordReset.backToLogin')}</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    width: '100%', maxWidth: 520, alignSelf: 'center', padding: SPACING.lg,
    borderRadius: RADII.xl, backgroundColor: 'rgba(255,255,255,0.96)',
    borderWidth: 1, borderColor: 'rgba(22,66,44,0.14)', gap: SPACING.md,
  },
  headingRow: { flexDirection: 'row', alignItems: 'center', gap: SPACING.md },
  iconBubble: { width: 42, height: 42, borderRadius: 16, alignItems: 'center', justifyContent: 'center', backgroundColor: '#EAF4E8' },
  headingCopy: { flex: 1, gap: 3 },
  title: { color: COLORS.forest, fontSize: 17, fontWeight: '800' },
  body: { color: COLORS.muted, fontSize: 12, lineHeight: 17 },
  fields: { gap: 10 },
  label: { color: COLORS.ink, fontSize: 12, fontWeight: '700', marginTop: 2 },
  input: { minHeight: 46, borderWidth: 1, borderColor: COLORS.border, backgroundColor: '#F8FAF8', borderRadius: 14, paddingHorizontal: 14, color: COLORS.ink, fontSize: 14 },
  codeInput: { textAlign: 'center', fontSize: 19, fontWeight: '800', letterSpacing: 8 },
  timerRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  timer: { color: COLORS.muted, fontSize: 11, flexShrink: 1 },
  inlineButton: { paddingVertical: 5, paddingHorizontal: 2 },
  inlineButtonText: { color: '#0E4F7E', fontSize: 11, fontWeight: '700' },
  disabled: { opacity: 0.45 },
  notice: { color: COLORS.forest, backgroundColor: '#F0F8EE', borderRadius: 13, padding: 12, fontSize: 12, lineHeight: 18 },
  error: { color: COLORS.danger, fontSize: 12, lineHeight: 17 },
  spinner: { alignSelf: 'center' },
  backButton: { alignSelf: 'flex-start', paddingVertical: 6 },
  backText: { color: COLORS.muted, textDecorationLine: 'underline', fontSize: 12, fontWeight: '600' },
});
