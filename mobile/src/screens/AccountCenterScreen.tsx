import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Alert,
  Linking,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import type {
  AccountNotificationItem,
  AccountProfile,
  AuthSession,
  PersonalIdentityKycItem,
  RoleCode,
} from '@/types/domain';
import { ROLE_MATRIX } from '@/constants/rbac';
import { mobileApiClient } from '@/services/apiClient';
import { COLORS, RADII, SHADOWS, SPACING, TYPOGRAPHY } from '@/theme';
import { formatDateTimeVi, getInitials } from '@/utils/formatters';
import { detectPhoneCountry, normalizeE164Phone } from '@/utils/contactValidation';
import { PrimaryButton } from '@/components/common/PrimaryButton';
import { PhoneChannelChoice, usePhoneChannels, usePhoneCooldown, type PhoneDeliveryChannel } from '@/components/eotp/PhoneChannelChoice';
import { PillChip } from '@/components/common/PillChip';
import { UserSocialProfilePanel } from '@/components/profile/UserSocialProfilePanel';
import type { PersonalUserProfile } from '@/types/socialProfile';

interface AccountCenterScreenProps {
  session: AuthSession | null;
  activeRole: RoleCode;
  initialSubTab?: 'PROFILE' | 'NOTIFICATIONS' | 'SECURITY' | 'RBAC';
  onSwitchRole: (role: RoleCode) => Promise<void> | void;
  onOpenPortal: () => void;
  onOpenLogin: () => void;
  onSignOut: () => Promise<void> | void;
  onNotificationsUpdated: () => void;
  onOpenCommunity: () => void;
}

export const AccountCenterScreen: React.FC<AccountCenterScreenProps> = ({
  session,
  activeRole,
  initialSubTab,
  onSwitchRole,
  onOpenPortal,
  onOpenLogin,
  onSignOut,
  onNotificationsUpdated,
  onOpenCommunity,
}) => {
  const { t, i18n } = useTranslation();

  const [deletionBusy, setDeletionBusy] = useState(false);
  function requestDeletion() {
    Alert.alert(
      t('account.deleteTitle'),
      t('account.deleteMessage'),
      [
        { text: t('account.deleteCancel'), style: 'cancel' },
        {
          text: t('account.deleteSubmit'),
          style: 'destructive',
          onPress: async () => {
            setDeletionBusy(true);
            try {
              const receipt = await mobileApiClient.requestAccountDeletion();
              Alert.alert(t('account.deleteReceived'), `#${receipt.id}`);
            } catch (err) {
              Alert.alert(
                t('account.deleteFailed'),
                err instanceof Error ? err.message : t('account.retryLater')
              );
            } finally {
              setDeletionBusy(false);
            }
          },
        },
      ]
    );
  }

  const [subTab, setSubTab] = useState<'PROFILE' | 'NOTIFICATIONS' | 'SECURITY' | 'RBAC'>(
    initialSubTab ?? 'PROFILE'
  );
  useEffect(() => {
    if (initialSubTab) setSubTab(initialSubTab);
  }, [initialSubTab]);

  const [profile, setProfile] = useState<AccountProfile | null>(null);
  const [socialRevision, setSocialRevision] = useState(0);
  const [notifications, setNotifications] = useState<AccountNotificationItem[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [identityKycList, setIdentityKycList] = useState<PersonalIdentityKycItem[]>([]);
  const [kycCccd, setKycCccd] = useState('');
  const [loading, setLoading] = useState(false);

  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [emailChangePassword, setEmailChangePassword] = useState('');
  const [otpChallengeId, setOtpChallengeId] = useState<string | null>(null);
  const [otpCode, setOtpCode] = useState('');
  const [otpBusy, setOtpBusy] = useState(false);
  const [deliveryChannel, setDeliveryChannel] = useState<PhoneDeliveryChannel>('sms');
  const phoneChannels = usePhoneChannels(session?.userId);
  const phoneCooldown = usePhoneCooldown();
  const zaloAvailable = phoneChannels.zalo && detectPhoneCountry(phone) === 'VN';
  const otpEpoch = useRef(0);
  useEffect(() => {
    otpEpoch.current += 1; setOtpChallengeId(null); setOtpCode(''); setOtpBusy(false);
    setNotice(null); setError(null);
    return () => { otpEpoch.current += 1; };
  }, [session?.userId, phone, email, deliveryChannel]);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadAccount = useCallback(async () => {
    if (!session) return;
    setLoading(true);
    setError(null);
    try {
      const [prof, feed, kycRows] = await Promise.all([
        mobileApiClient.getAccountProfile(),
        mobileApiClient.getAccountNotifications(false, 0, 30),
        mobileApiClient.listMyIdentityKyc().catch(() => []),
      ]);
      setProfile(prof);
      setSocialRevision(value => value + 1);
      setFirstName(prof.firstName);
      setLastName(prof.lastName);
      setEmail(prof.email);
      setPhone(prof.phone || '');
      setNotifications(feed.items);
      setUnreadCount(feed.unreadCount);
      setIdentityKycList(kycRows);
    } catch (err) {
      setError(err instanceof Error ? err.message : t('account.loadFailed'));
    } finally {
      setLoading(false);
    }
  }, [session, t]);

  useEffect(() => {
    void loadAccount();
  }, [loadAccount]);

  const handleSocialProfileChanged = (updated: PersonalUserProfile) => {
    if (updated.id !== session?.userId) return;
    setFirstName(draft => draft === profile?.firstName ? updated.firstName : draft);
    setLastName(draft => draft === profile?.lastName ? updated.lastName : draft);
    setProfile(saved => saved ? { ...saved, firstName: updated.firstName, lastName: updated.lastName } : saved);
  };

  const emailChangedFromSaved = Boolean(
    profile && email.trim().toLowerCase() !== profile.email.trim().toLowerCase()
  );
  const emailMatchesSaved = Boolean(profile && !emailChangedFromSaved);
  const verifiedEmailIsCurrent = Boolean(profile?.emailVerified && emailMatchesSaved);
  const phoneMatchesSaved = Boolean(profile && phone.trim() === (profile.phone ?? '').trim());
  const verifiedPhoneIsCurrent = Boolean(
    profile?.phoneVerified && phoneMatchesSaved && phone.trim()
  );

  const handleSaveProfile = async () => {
    setError(null);
    setNotice(null);
    const cleanPhone = phone.trim();
    const normalizedPhone = cleanPhone
      ? normalizeE164Phone(cleanPhone, detectPhoneCountry(cleanPhone)) ?? cleanPhone
      : null;
    try {
      const updated = await mobileApiClient.updateAccountProfile({
        firstName: firstName.trim(),
        lastName: lastName.trim(),
        email: email.trim(),
        phone: normalizedPhone,
        currentPassword: emailChangedFromSaved || !phoneMatchesSaved ? emailChangePassword : undefined,
      });
      setProfile(updated);
      if (updated.firstName !== profile?.firstName || updated.lastName !== profile?.lastName) {
        setSocialRevision(value => value + 1);
      }
      setEmail(updated.email);
      setPhone(updated.phone ?? '');
      setEmailChangePassword('');
      setNotice(t('account.profileUpdated'));
    } catch (err) {
      setError(err instanceof Error ? err.message : t('account.profileUpdateFailed'));
    }
  };

  const handleRequestOtp = async (channel: 'EMAIL' | 'PHONE') => {
    if (otpBusy || (channel === 'PHONE' && (phoneCooldown.seconds > 0 || (deliveryChannel === 'zalo' && !zaloAvailable)))) return;
    const epoch = otpEpoch.current; setOtpBusy(true);
    if (channel === 'PHONE') phoneCooldown.start();
    setError(null);
    setNotice(null);
    try {
      const ch = await mobileApiClient.requestAccountVerification(
        channel,
        channel === 'EMAIL' ? email : phone,
        channel === 'PHONE' ? deliveryChannel : undefined
      );
      if (epoch !== otpEpoch.current) return;
      setOtpChallengeId(ch.challengeId);
      setNotice(ch.deliveryMessage);
    } catch (err) {
      if (epoch === otpEpoch.current) setError(err instanceof Error ? err.message : t('account.otpSendFailed'));
    } finally { if (epoch === otpEpoch.current) setOtpBusy(false); }
  };

  const handleVerifyOtp = async () => {
    if (otpBusy || !otpChallengeId || !otpCode.trim()) return;
    const epoch = otpEpoch.current; setOtpBusy(true);
    setError(null);
    try {
      const updated = await mobileApiClient.verifyAccountOtp(otpChallengeId, otpCode);
      if (epoch !== otpEpoch.current) return;
      setProfile(updated);
      setOtpChallengeId(null);
      setOtpCode('');
      setNotice(t('account.otpVerifySuccess'));
    } catch (err) {
      if (epoch === otpEpoch.current) setError(err instanceof Error ? err.message : t('account.otpVerifyFailed'));
    } finally { if (epoch === otpEpoch.current) setOtpBusy(false); }
  };

  const handleChangePassword = async () => {
    if (!newPassword) return;
    setError(null);
    setNotice(null);
    try {
      const res = await mobileApiClient.changeAccountPassword({
        currentPassword,
        newPassword,
        revokeOtherSessions: false,
      });
      setCurrentPassword('');
      setNewPassword('');
      setNotice(res.message);
    } catch (err) {
      setError(err instanceof Error ? err.message : t('account.passwordChangeFailed'));
    }
  };

  const handleTogglePreference = async (
    key: 'emailTicketEnabled' | 'emailReceiptEnabled' | 'inAppNotificationsEnabled',
    val: boolean
  ) => {
    if (!profile) return;
    try {
      const updated = await mobileApiClient.updateAccountSettings({
        emailTicketEnabled: key === 'emailTicketEnabled' ? val : profile.emailTicketEnabled,
        emailReceiptEnabled: key === 'emailReceiptEnabled' ? val : profile.emailReceiptEnabled,
        inAppNotificationsEnabled:
          key === 'inAppNotificationsEnabled' ? val : profile.inAppNotificationsEnabled,
        defaultCheckinNote: profile.defaultCheckinNote,
      });
      setProfile(updated);
    } catch (err) {
      setError(err instanceof Error ? err.message : t('account.prefsSaveFailed'));
    }
  };

  if (!session) {
    return (
      <ScrollView style={styles.root} contentContainerStyle={styles.guestWrap}>
        <View style={styles.guestCard}>
          <View style={styles.guestIcon}>
            <Ionicons name="person-circle-outline" size={34} color={COLORS.mint} />
          </View>
          <Text style={styles.guestTitle}>
            {t('account.guestTitle')}
          </Text>
          <Text style={styles.guestSub}>
            {t('account.guestBody')}
          </Text>
          <View style={{ width: '100%', gap: SPACING.sm }}>
            <PrimaryButton
              label={t('account.signInBtn')}
              icon="log-in-outline"
              onPress={onOpenLogin}
              variant="forest"
            />
            <PrimaryButton
              label={t('account.privacyBtn')}
              icon="shield-checkmark-outline"
              variant="outline"
              onPress={() =>
                void Linking.openURL('https://arenapulse.online/privacy-policy.html')
              }
            />
          </View>
        </View>
      </ScrollView>
    );
  }

  return (
    <View style={styles.root}>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={styles.subTabsBar}
        contentContainerStyle={styles.subTabsContent}
      >
        <PillChip
          label={t('account.tabProfile')}
          icon="person-outline"
          active={subTab === 'PROFILE'}
          onPress={() => setSubTab('PROFILE')}
        />
        <PillChip
          label={t('account.tabAlerts', { count: unreadCount })}
          icon="notifications-outline"
          active={subTab === 'NOTIFICATIONS'}
          onPress={() => setSubTab('NOTIFICATIONS')}
        />
        <PillChip
          label={t('account.tabSecurity')}
          icon="lock-closed-outline"
          active={subTab === 'SECURITY'}
          onPress={() => setSubTab('SECURITY')}
        />
        <PillChip
          label={t('account.tabRoles')}
          icon="layers-outline"
          active={subTab === 'RBAC'}
          onPress={() => setSubTab('RBAC')}
        />
      </ScrollView>

      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={loading}
            onRefresh={() => void loadAccount()}
            tintColor={COLORS.forest}
          />
        }
      >
        {/* Identity Hero Card */}
        <View style={styles.accountCard}>
          <View style={styles.identityRow}>
            <View style={styles.avatarBig}>
              <Text style={styles.avatarBigText}>
                {getInitials(profile ? `${profile.lastName} ${profile.firstName}`.trim() : session.fullName || session.username)}
              </Text>
            </View>
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={styles.accountTag}>@{session.username}</Text>
              <Text style={styles.accountName} numberOfLines={1}>
                {profile ? `${profile.lastName} ${profile.firstName}`.trim() || session.username : session.fullName || session.username}
              </Text>
              <Text style={styles.accountSub}>
                {ROLE_MATRIX[activeRole]?.displayName || activeRole}
              </Text>
            </View>
            {verifiedEmailIsCurrent ? (
              <View style={styles.verifiedBadge}>
                <Ionicons name="checkmark-circle" size={13} color={COLORS.mintInk} />
                <Text style={styles.verifiedText}>Email OK</Text>
              </View>
            ) : null}
          </View>

          <View style={styles.btnRow}>
            {activeRole !== 'USER' ? (
              <View style={{ flex: 1.2 }}>
                <PrimaryButton
                  label={t('account.openPortalBtn', { role: activeRole })}
                  icon="shield-checkmark-outline"
                  onPress={onOpenPortal}
                  variant="mint"
                  compact
                />
              </View>
            ) : null}
            <View style={{ flex: 1 }}>
              <PrimaryButton
                label={t('account.switchBtn')}
                icon="swap-horizontal-outline"
                onPress={onOpenLogin}
                variant="outline"
                compact
              />
            </View>
            <View style={{ flex: 1 }}>
              <PrimaryButton
                label={t('account.signOutBtn')}
                icon="log-out-outline"
                onPress={() => void onSignOut()}
                variant="danger"
                compact
              />
            </View>
          </View>
        </View>

        {notice ? (
          <View style={styles.noticeBox}>
            <Ionicons name="checkmark-circle" size={16} color={COLORS.forest} />
            <Text style={styles.noticeText}>{notice}</Text>
          </View>
        ) : null}
        {error ? (
          <View style={styles.errorBox}>
            <Ionicons name="alert-circle" size={16} color={COLORS.danger} />
            <Text style={styles.errorText}>{error}</Text>
          </View>
        ) : null}

        {subTab === 'PROFILE' && profile ? (
          <UserSocialProfilePanel
            key={`${session.userId}:${socialRevision}`}
            userId={session.userId}
            currentUserId={session.userId}
            onChanged={handleSocialProfileChanged}
            onOpenCommunity={onOpenCommunity}
          />
        ) : null}

        {subTab === 'PROFILE' && profile ? (
          <View style={styles.card}>
            <Text style={styles.cardTitle}>
              {t('account.profileCardTitle')}
            </Text>

            <View style={{ flexDirection: 'row', gap: SPACING.sm }}>
              <View style={{ flex: 1 }}>
                <Text style={styles.label}>{t('account.lastNameLabel')}</Text>
                <TextInput value={lastName} onChangeText={setLastName} style={styles.input} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.label}>{t('account.firstNameLabel')}</Text>
                <TextInput value={firstName} onChangeText={setFirstName} style={styles.input} />
              </View>
            </View>

            <Text style={styles.label}>
              Email{' '}
              <Text style={{ color: verifiedEmailIsCurrent ? COLORS.success : COLORS.coral }}>
                {verifiedEmailIsCurrent
                  ? t('account.verifiedTag')
                  : t('account.verifyRequiredTag')}
              </Text>
            </Text>
            <TextInput
              value={email}
              onChangeText={(value) => {
                setEmail(value);
                setOtpChallengeId(null);
                setOtpCode('');
              }}
              autoCapitalize="none"
              keyboardType="email-address"
              style={styles.input}
            />
            {emailChangedFromSaved || !phoneMatchesSaved ? (
              <>
                <Text style={styles.label}>
                  {t('account.currentPasswordEmailLabel')}
                </Text>
                <TextInput
                  value={emailChangePassword}
                  onChangeText={setEmailChangePassword}
                  secureTextEntry
                  autoCapitalize="none"
                  style={styles.input}
                />
              </>
            ) : null}

            <Text style={styles.label}>
              {t('account.phoneLabel')}{' '}
              {verifiedPhoneIsCurrent ? t('account.verifiedTag') : ''}
            </Text>
            <TextInput
              value={phone}
              onChangeText={(value) => {
                setPhone(value);
                setOtpChallengeId(null);
                setOtpCode('');
              }}
              keyboardType="phone-pad"
              style={styles.input}
            />

            <PrimaryButton
              label={t('account.saveProfileBtn')}
              icon="save-outline"
              onPress={() => void handleSaveProfile()}
              variant="forest"
            />

            {!verifiedPhoneIsCurrent && <PhoneChannelChoice value={deliveryChannel} onChange={setDeliveryChannel}
              disabled={otpBusy} zaloAvailable={zaloAvailable} />}
            <View style={styles.btnRow}>
              {!verifiedEmailIsCurrent ? (
                <View style={{ flex: 1 }}>
                  <PrimaryButton
                    label="OTP Email"
                    icon="mail-outline"
                    onPress={() => void handleRequestOtp('EMAIL')}
                    variant="outline"
                    compact
                    disabled={otpBusy || emailChangedFromSaved || !email.trim()}
                  />
                </View>
              ) : null}
              {!verifiedPhoneIsCurrent && phone.trim().length > 0 ? (
                <View style={{ flex: 1 }}>
                  <PrimaryButton
                    label={phoneCooldown.seconds > 0 ? `${i18n.language.startsWith('en') ? 'Resend in' : 'Gửi lại sau'} ${phoneCooldown.seconds}s` : `OTP ${deliveryChannel === 'zalo' ? 'Zalo' : 'SMS'}`}
                    icon="call-outline"
                    onPress={() => void handleRequestOtp('PHONE')}
                    variant="outline"
                    compact
                    disabled={otpBusy || phoneCooldown.seconds > 0 || !phoneMatchesSaved || (deliveryChannel === 'zalo' && !zaloAvailable)}
                  />
                </View>
              ) : null}
            </View>

            {otpChallengeId ? (
              <View style={styles.otpBox}>
                <Text style={styles.label}>{t('account.enterOtpLabel')}</Text>
                <TextInput
                  value={otpCode}
                  onChangeText={setOtpCode}
                  keyboardType="numeric"
                  placeholder="123456"
                  style={styles.input}
                />
                <PrimaryButton
                  label={t('account.confirmOtpBtn')}
                  disabled={otpBusy}
                  onPress={() => void handleVerifyOtp()}
                  variant="forest"
                  compact
                />
              </View>
            ) : null}
          </View>
        ) : null}

        {subTab === 'NOTIFICATIONS' ? (
          <View style={styles.card}>
            <View style={styles.rowBetween}>
              <Text style={styles.cardTitle}>
                {t('account.personalAlertsTitle', { count: unreadCount })}
              </Text>
              {unreadCount > 0 ? (
                <Pressable
                  onPress={async () => {
                    await mobileApiClient.markAllNotificationsRead();
                    await loadAccount();
                    onNotificationsUpdated();
                  }}
                >
                  <Text style={styles.linkText}>{t('account.markAllRead')}</Text>
                </Pressable>
              ) : null}
            </View>

            {notifications.length === 0 ? (
              <Text style={styles.muted}>
                {t('account.noPersonalAlerts')}
              </Text>
            ) : (
              notifications.map((n) => (
                <Pressable
                  key={n.id}
                  onPress={async () => {
                    if (!n.read) {
                      await mobileApiClient.markNotificationRead(n.id);
                      await loadAccount();
                      onNotificationsUpdated();
                    }
                  }}
                  style={[styles.notifItem, !n.read && styles.notifUnread]}
                >
                  <View style={styles.rowBetween}>
                    <Text style={styles.notifTitle}>{n.title}</Text>
                    {!n.read ? <View style={styles.unreadDot} /> : null}
                  </View>
                  <Text style={styles.notifBody}>{n.body}</Text>
                  <Text style={styles.notifTime}>
                    {n.category} • {formatDateTimeVi(n.createdAt)}
                  </Text>
                </Pressable>
              ))
            )}
          </View>
        ) : null}

        {subTab === 'SECURITY' && profile ? (
          <>
            <View style={styles.card}>
              <Text style={styles.cardTitle}>
                {t('account.prefsTitle')}
              </Text>
              <View style={styles.rowBetween}>
                <Text style={styles.label}>{t('account.prefEmailPasses')}</Text>
                <Switch
                  value={profile.emailTicketEnabled}
                  onValueChange={(v) => void handleTogglePreference('emailTicketEnabled', v)}
                />
              </View>
              <View style={styles.rowBetween}>
                <Text style={styles.label}>
                  {t('account.prefEmailReceipts')}
                </Text>
                <Switch
                  value={profile.emailReceiptEnabled}
                  onValueChange={(v) => void handleTogglePreference('emailReceiptEnabled', v)}
                />
              </View>
              <View style={styles.rowBetween}>
                <Text style={styles.label}>
                  {t('account.prefInApp')}
                </Text>
                <Switch
                  value={profile.inAppNotificationsEnabled}
                  onValueChange={(v) => void handleTogglePreference('inAppNotificationsEnabled', v)}
                />
              </View>
            </View>

            <View style={styles.card}>
              <Text style={styles.cardTitle}>{t('account.changePasswordTitle')}</Text>
              <TextInput
                value={currentPassword}
                onChangeText={setCurrentPassword}
                placeholder={t('account.currentPasswordPlaceholder')}
                placeholderTextColor={COLORS.subtleText}
                secureTextEntry
                style={styles.input}
              />
              <TextInput
                value={newPassword}
                onChangeText={setNewPassword}
                placeholder={t('account.newPasswordPlaceholder')}
                placeholderTextColor={COLORS.subtleText}
                secureTextEntry
                style={styles.input}
              />
              <PrimaryButton
                label={t('account.updatePasswordBtn')}
                icon="key-outline"
                onPress={() => void handleChangePassword()}
                variant="ink"
              />
            </View>

            <View style={styles.card}>
              <Text style={styles.cardTitle}>
                {t('account.identityKycTitle')}
              </Text>
              {identityKycList.length > 0 ? (
                <Text style={styles.muted}>
                  {t('account.identityKycStatus')}{' '}
                  <Text style={{ fontWeight: '800', color: COLORS.forest }}>
                    {identityKycList[0].status} ({identityKycList[0].maskedCccdNumber})
                  </Text>
                </Text>
              ) : (
                <Text style={styles.muted}>
                  {t('account.identityKycHint')}
                </Text>
              )}
              <TextInput
                value={kycCccd}
                onChangeText={(v) => setKycCccd(v.replace(/[^0-9]/g, ''))}
                placeholder={t('account.identityKycPlaceholder')}
                placeholderTextColor={COLORS.subtleText}
                keyboardType="number-pad"
                maxLength={12}
                style={styles.input}
              />
              <PrimaryButton
                label={t('account.identityKycSubmitBtn')}
                icon="id-card-outline"
                compact
                variant="forest"
                disabled={kycCccd.trim().length < 9}
                onPress={async () => {
                  setError(null);
                  try {
                    const submitted = await mobileApiClient.submitPersonalIdentityKyc({
                      fullName: `${lastName} ${firstName}`.trim() || session.fullName,
                      cccdNumber: kycCccd.trim(),
                    });
                    setIdentityKycList((prev) => [submitted, ...prev]);
                    setKycCccd('');
                    setNotice(t('account.identityKycSuccess'));
                  } catch (err) {
                    setError(err instanceof Error ? err.message : t('account.identityKycFailed'));
                  }
                }}
              />
            </View>

            <View style={styles.card}>
              <Text style={styles.cardTitle}>
                {t('account.privacyTitle')}
              </Text>
              <PrimaryButton
                label={t('account.privacyBtn')}
                icon="document-text-outline"
                variant="outline"
                compact
                onPress={() =>
                  void Linking.openURL('https://arenapulse.online/privacy-policy.html')
                }
              />
              <PrimaryButton
                label={t('account.requestDeleteBtn')}
                icon="trash-outline"
                variant="outline"
                compact
                disabled={deletionBusy}
                onPress={requestDeletion}
              />
            </View>
          </>
        ) : null}

        {subTab === 'RBAC' ? (
          <View style={styles.card}>
            <Text style={styles.cardTitle}>
              {t('account.grantedRolesTitle')}
            </Text>
            {session.roles.map((grant, idx) => {
              const isCurrent = grant.roleCode === activeRole;
              return (
                <Pressable
                  key={`${grant.roleCode}-${grant.tenantId ?? idx}`}
                  onPress={() => void onSwitchRole(grant.roleCode)}
                  style={[styles.matrixRow, isCurrent && styles.matrixRowActive]}
                >
                  <View style={styles.rowBetween}>
                    <Text style={styles.matrixRole}>
                      {grant.roleCode} • {ROLE_MATRIX[grant.roleCode]?.displayName}
                    </Text>
                    {isCurrent ? (
                      <Ionicons name="checkmark-circle" size={17} color={COLORS.forest} />
                    ) : (
                      <Ionicons name="chevron-forward" size={16} color={COLORS.muted} />
                    )}
                  </View>
                  <Text style={styles.matrixSub}>
                    {t('account.scopeLabel')}: {grant.scope}
                    {grant.tenantId ? ` (${grant.tenantId.slice(0, 8)})` : ''}
                    {isCurrent
                      ? t('account.inUseTag')
                      : t('account.tapToSwitchTag')}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        ) : null}
      </ScrollView>
    </View>
  );
};

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: COLORS.canvas },
  guestWrap: { padding: SPACING.lg, flexGrow: 1, justifyContent: 'center' },
  guestCard: {
    backgroundColor: COLORS.white,
    borderRadius: RADII.xxl,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: SPACING.xxl,
    alignItems: 'center',
    gap: SPACING.md,
    ...(SHADOWS.card as object),
  },
  guestIcon: {
    width: 60,
    height: 60,
    borderRadius: RADII.pill,
    backgroundColor: COLORS.forest,
    alignItems: 'center',
    justifyContent: 'center',
  },
  guestTitle: { ...TYPOGRAPHY.screenTitle, color: COLORS.ink, textAlign: 'center' },
  guestSub: { ...TYPOGRAPHY.body, color: COLORS.muted, textAlign: 'center' },
  subTabsBar: {
    flexGrow: 0,
    backgroundColor: COLORS.white,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: COLORS.border,
    ...(SHADOWS.soft as object),
  },
  subTabsContent: {
    paddingHorizontal: SPACING.lg,
    paddingVertical: SPACING.sm + 2,
    gap: SPACING.sm,
  },
  content: { padding: SPACING.lg, gap: SPACING.md + 2, paddingBottom: 36 },
  accountCard: {
    backgroundColor: COLORS.forestDark,
    borderRadius: RADII.xxl,
    padding: SPACING.lg + 2,
    gap: SPACING.md,
    ...(SHADOWS.card as object),
  },
  identityRow: { flexDirection: 'row', alignItems: 'center', gap: SPACING.md },
  avatarBig: {
    width: 50,
    height: 50,
    borderRadius: RADII.pill,
    backgroundColor: COLORS.forest,
    borderWidth: 1.5,
    borderColor: 'rgba(231, 247, 212, 0.45)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarBigText: { color: COLORS.mint, fontSize: 16, fontWeight: '800' },
  accountTag: { fontSize: 11, fontWeight: '700', color: COLORS.mint },
  accountName: { ...TYPOGRAPHY.sectionTitle, color: COLORS.white },
  accountSub: { fontSize: 12, color: 'rgba(255,255,255,0.78)' },
  verifiedBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: COLORS.mint,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: RADII.pill,
  },
  verifiedText: { fontSize: 10, fontWeight: '800', color: COLORS.mintInk },
  btnRow: { flexDirection: 'row', gap: SPACING.sm },
  card: {
    backgroundColor: COLORS.white,
    borderRadius: RADII.xl,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: SPACING.lg,
    gap: SPACING.sm + 2,
    ...(SHADOWS.soft as object),
  },
  cardTitle: { ...TYPOGRAPHY.sectionTitle, color: COLORS.ink },
  label: { fontSize: 12, fontWeight: '700', color: COLORS.bodyInk },
  muted: { fontSize: 12.5, color: COLORS.muted, lineHeight: 18 },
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
  otpBox: {
    gap: SPACING.sm,
    marginTop: 6,
    paddingTop: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: COLORS.borderLight,
  },
  rowBetween: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  linkText: { fontSize: 12, fontWeight: '700', color: COLORS.sky },
  notifItem: {
    padding: SPACING.md,
    borderRadius: RADII.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    gap: 4,
  },
  notifUnread: { backgroundColor: COLORS.forestSoft, borderColor: '#CBE3D3' },
  unreadDot: {
    width: 8,
    height: 8,
    borderRadius: 99,
    backgroundColor: COLORS.coral,
  },
  notifTitle: { fontSize: 13, fontWeight: '700', color: COLORS.ink, flex: 1 },
  notifBody: { fontSize: 12, color: COLORS.bodyInk, lineHeight: 17 },
  notifTime: { fontSize: 10.5, color: COLORS.subtleText },
  matrixRow: {
    padding: SPACING.md,
    borderRadius: RADII.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    gap: 3,
  },
  matrixRowActive: { backgroundColor: COLORS.forestSoft, borderColor: COLORS.forest },
  matrixRole: { fontSize: 13, fontWeight: '700', color: COLORS.ink },
  matrixSub: { fontSize: 11.5, color: COLORS.muted },
  noticeBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: COLORS.successBg,
    borderRadius: RADII.lg,
    padding: SPACING.md,
  },
  noticeText: { flex: 1, fontSize: 12.5, color: COLORS.forest, fontWeight: '600' },
  errorBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: COLORS.dangerBg,
    borderRadius: RADII.lg,
    padding: SPACING.md,
  },
  errorText: { flex: 1, fontSize: 12.5, color: COLORS.danger, fontWeight: '600' },
});
