import React, { useEffect, useRef, useState } from 'react';
import { View, Text, TextInput, StyleSheet } from 'react-native';
import { useTranslation } from 'react-i18next';
import { mobileApiClient } from '@/services/apiClient';
import type { AccountVerificationChallenge, AuthSession } from '@/types/domain';
import { PrimaryButton } from '@/components/common/PrimaryButton';
import { COLORS } from '@/theme';

interface Props {
  username: string;
  password: string;
  onAuthenticated: (session: AuthSession) => void | Promise<void>;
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
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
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
      const result = await mobileApiClient.requestRegistrationEmailOtp(username, password);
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

  const verify = async () => {
    if (inFlightRef.current || !challenge || otpSeconds <= 0 || !/^\d{6}$/.test(otp)) return;
    inFlightRef.current = true;
    const epoch = ++epochRef.current;
    setAction('verifying'); setError('');
    try {
      const session = await mobileApiClient.completeRegistrationEmailOtp(challenge.challengeId, otp);
      if (epochRef.current !== epoch) return;
      mobileApiClient.setAccessToken(session.accessToken);
      await onAuthenticated(session);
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

  return <View style={styles.card}>
    <Text accessibilityRole="header" style={styles.title}>{t('auth.emailOnboarding.title')}</Text>
    <Text style={styles.body}>{t('auth.emailOnboarding.body')}</Text>
    <PrimaryButton label={sendLabel} disabled={busy || cooldown > 0} variant="outline" onPress={() => void send()} />
    {challenge && <View style={styles.otpBox}>
      <View style={styles.otpHeader}>
        <Text style={styles.targetText}>{t('auth.emailOnboarding.code', { target: challenge.maskedTarget })}</Text>
        <View style={[styles.timerPill, otpExpired ? styles.timerExpired : styles.timerActive]}>
          <Text accessibilityLiveRegion="polite" style={[styles.timerText, otpExpired ? styles.timerExpiredText : styles.timerActiveText]}>
            {otpExpired ? t('auth.emailOnboarding.expiredBadge') : t('auth.emailOnboarding.expiresIn', { time: formattedRemaining })}
          </Text>
        </View>
      </View>
      <TextInput value={otp} onChangeText={value => setOtp(value.replace(/\D/g, ''))} keyboardType="number-pad"
        autoComplete="one-time-code" textContentType="oneTimeCode" maxLength={6} editable={!busy && !otpExpired}
        placeholder={t('auth.emailOnboarding.otpPlaceholder')} placeholderTextColor="#94A3B8"
        accessibilityLabel={t('auth.emailOnboarding.code', { target: challenge.maskedTarget })}
        style={[styles.input, otpExpired && styles.inputDisabled]} />
      {otpExpired ? <Text accessibilityRole="alert" style={styles.expiredHint}>{t('auth.emailOnboarding.expiredHint')}</Text> : null}
      <PrimaryButton label={action === 'verifying' ? t('auth.emailOnboarding.verifying') : t('auth.emailOnboarding.verify')}
        disabled={busy || otpExpired || !/^\d{6}$/.test(otp)} variant="forest" onPress={() => void verify()} />
    </View>}
    {notice ? <Text accessibilityLiveRegion="polite" style={styles.noticeText}>{notice}</Text> : null}
    {error ? <Text accessibilityRole="alert" style={styles.errorText}>{error}</Text> : null}
    <PrimaryButton label={t('auth.emailOnboarding.back')} variant="outline" onPress={handleCancel} />
  </View>;
}
const styles = StyleSheet.create({
  card: { width: '100%', maxWidth: 440, alignSelf: 'center', marginVertical: 32, padding: 20, gap: 14, borderRadius: 24, borderWidth: 1, borderColor: '#D6E4DA', backgroundColor: COLORS.white },
  title: { fontSize: 20, fontWeight: '700', color: '#16422C' },
  body: { fontSize: 13, lineHeight: 19, color: '#475569' },
  otpBox: { gap: 10, padding: 14, borderRadius: 16, backgroundColor: '#F4F8F4', borderWidth: 1, borderColor: '#DCE8DF' },
  otpHeader: { gap: 6 },
  targetText: { fontSize: 13, fontWeight: '600', color: COLORS.ink },
  timerPill: { alignSelf: 'flex-start', paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999 },
  timerActive: { backgroundColor: '#E7F7D4' },
  timerExpired: { backgroundColor: '#FEE2E2' },
  timerText: { fontSize: 12, fontWeight: '700', fontVariant: ['tabular-nums'] },
  timerActiveText: { color: '#16422C' },
  timerExpiredText: { color: '#B91C1C' },
  input: { borderWidth: 1, borderColor: '#CBD5E1', borderRadius: 12, paddingVertical: 12, paddingHorizontal: 14, backgroundColor: COLORS.white, color: COLORS.ink, fontSize: 18, fontWeight: '700', letterSpacing: 6, textAlign: 'center' },
  inputDisabled: { opacity: 0.55 },
  expiredHint: { fontSize: 12, lineHeight: 17, color: '#92400E' },
  noticeText: { fontSize: 13, color: '#16422C' },
  errorText: { fontSize: 13, color: COLORS.coral },
});
