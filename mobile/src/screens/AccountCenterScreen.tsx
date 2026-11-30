import React, { useCallback, useEffect, useState } from 'react';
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
import type {
  AccountNotificationItem,
  AccountProfile,
  AuthSession,
  RoleCode,
} from '@/types/domain';
import { ROLE_MATRIX } from '@/constants/rbac';
import { mobileApiClient } from '@/services/apiClient';
import { COLORS, RADII, SPACING, TYPOGRAPHY } from '@/theme';
import { formatDateTimeVi } from '@/utils/formatters';
import { PrimaryButton } from '@/components/common/PrimaryButton';
import { PillChip } from '@/components/common/PillChip';

interface AccountCenterScreenProps {
  session: AuthSession | null;
  activeRole: RoleCode;
  onSwitchRole: (role: RoleCode) => Promise<void> | void;
  onOpenPortal: () => void;
  onOpenLogin: () => void;
  onSignOut: () => Promise<void> | void;
  onNotificationsUpdated: () => void;
}

export const AccountCenterScreen: React.FC<AccountCenterScreenProps> = ({
  session,
  activeRole,
  onSwitchRole,
  onOpenPortal,
  onOpenLogin,
  onSignOut,
  onNotificationsUpdated,
}) => {
  const [deletionBusy, setDeletionBusy] = useState(false);
  function requestDeletion() {
    Alert.alert('Yêu cầu xóa tài khoản', 'ArenaPulse sẽ tiếp nhận để xử lý dữ liệu thuộc tài khoản này.', [
      { text: 'Quay lại', style: 'cancel' },
      { text: 'Gửi yêu cầu', style: 'destructive', onPress: async () => {
        setDeletionBusy(true);
        try {
          const receipt = await mobileApiClient.requestAccountDeletion();
          Alert.alert('Đã tiếp nhận', `Mã yêu cầu ${receipt.id}`);
        } catch (error) {
          Alert.alert('Chưa gửi được yêu cầu', error instanceof Error ? error.message : 'Vui lòng thử lại.');
        } finally {
          setDeletionBusy(false);
        }
      } },
    ]);
  }

  const [subTab, setSubTab] = useState<'PROFILE' | 'NOTIFICATIONS' | 'SECURITY' | 'RBAC'>('PROFILE');
  const [profile, setProfile] = useState<AccountProfile | null>(null);
  const [notifications, setNotifications] = useState<AccountNotificationItem[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [loading, setLoading] = useState(false);

  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [emailChangePassword, setEmailChangePassword] = useState('');
  const [otpChallengeId, setOtpChallengeId] = useState<string | null>(null);
  const [otpCode, setOtpCode] = useState('');

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadAccount = useCallback(async () => {
    if (!session) return;
    setLoading(true);
    setError(null);
    try {
      const [prof, feed] = await Promise.all([
        mobileApiClient.getAccountProfile(),
        mobileApiClient.getAccountNotifications(false, 0, 30),
      ]);
      setProfile(prof);
      setFirstName(prof.firstName);
      setLastName(prof.lastName);
      setEmail(prof.email);
      setPhone(prof.phone || '');
      setNotifications(feed.items);
      setUnreadCount(feed.unreadCount);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Chưa tải được thông tin tài khoản.');
    } finally {
      setLoading(false);
    }
  }, [session]);

  useEffect(() => {
    void loadAccount();
  }, [loadAccount]);

  const emailChangedFromSaved = Boolean(profile && email.trim().toLowerCase() !== profile.email.trim().toLowerCase());
  const emailMatchesSaved = Boolean(profile && !emailChangedFromSaved);
  const verifiedEmailIsCurrent = Boolean(profile?.emailVerified && emailMatchesSaved);
  const phoneMatchesSaved = Boolean(profile && phone.trim() === (profile.phone ?? '').trim());
  const verifiedPhoneIsCurrent = Boolean(profile?.phoneVerified && phoneMatchesSaved && phone.trim());

  const handleSaveProfile = async () => {
    setError(null);
    setNotice(null);
    try {
      const updated = await mobileApiClient.updateAccountProfile({
        firstName: firstName.trim(),
        lastName: lastName.trim(),
        email: email.trim(),
        phone: phone.trim() || null,
        currentPassword: emailChangedFromSaved ? emailChangePassword : undefined,
      });
      setProfile(updated);
      setEmail(updated.email);
      setPhone(updated.phone ?? '');
      setEmailChangePassword('');
      setNotice('Đã lưu thông tin hồ sơ tài khoản.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Cập nhật hồ sơ thất bại.');
    }
  };

  const handleRequestOtp = async (channel: 'EMAIL' | 'PHONE') => {
    setError(null);
    setNotice(null);
    try {
      const ch = await mobileApiClient.requestAccountVerification(
        channel,
        channel === 'EMAIL' ? email : phone
      );
      setOtpChallengeId(ch.challengeId);
      setNotice(
        `${ch.deliveryMessage}${ch.sandboxHintOtp ? ` (OTP Sandbox: ${ch.sandboxHintOtp})` : ''}`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không gửi được mã OTP.');
    }
  };

  const handleVerifyOtp = async () => {
    if (!otpChallengeId || !otpCode.trim()) return;
    setError(null);
    try {
      const updated = await mobileApiClient.verifyAccountOtp(otpChallengeId, otpCode);
      setProfile(updated);
      setOtpChallengeId(null);
      setOtpCode('');
      setNotice('Xác thực OTP thành công.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Mã OTP không đúng.');
    }
  };

  const handleChangePassword = async () => {
    if (!currentPassword || !newPassword) return;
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
      setError(err instanceof Error ? err.message : 'Đổi mật khẩu thất bại.');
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
      setError(err instanceof Error ? err.message : 'Không lưu được cài đặt thông báo.');
    }
  };

  if (!session) {
    return (
      <ScrollView style={styles.root} contentContainerStyle={styles.content}>
        <View style={styles.accountCard}>
          <Text style={styles.accountTag}>TRUNG TÂM TÀI KHOẢN &amp; RBAC</Text>
          <Text style={styles.accountName}>Chế độ Khách vãng lai</Text>
          <Text style={styles.accountSub}>
            Đăng nhập bằng tài khoản Khách, Chủ sân, Nhân viên, Kế toán hoặc Quản trị để mở toàn bộ chức năng.
          </Text>
          <PrimaryButton label="Đăng nhập / Đăng ký ngay" onPress={onOpenLogin} variant="coral" />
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
        <PillChip label="Hồ sơ" active={subTab === 'PROFILE'} onPress={() => setSubTab('PROFILE')} />
        <PillChip
          label={`Thông báo (${unreadCount})`}
          active={subTab === 'NOTIFICATIONS'}
          onPress={() => setSubTab('NOTIFICATIONS')}
        />
        <PillChip label="Bảo mật" active={subTab === 'SECURITY'} onPress={() => setSubTab('SECURITY')} />
        <PillChip label="Vai trò RBAC" active={subTab === 'RBAC'} onPress={() => setSubTab('RBAC')} />
      </ScrollView>

      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={loading} onRefresh={() => void loadAccount()} />}
      >
        <View style={styles.accountCard}>
          <Text style={styles.accountTag}>ĐANG ĐĂNG NHẬP • @{session.username}</Text>
          <Text style={styles.accountName}>
            {session.fullName} ({activeRole})
          </Text>
          <Text style={styles.accountSub}>{ROLE_MATRIX[activeRole].displayName}</Text>
          <View style={styles.btnRow}>
            {activeRole !== 'USER' ? (
              <View style={{ flex: 1 }}>
                <PrimaryButton
                  label={`Mở Cổng ${activeRole}`}
                  onPress={onOpenPortal}
                  variant="coral"
                  compact
                />
              </View>
            ) : null}
            <View style={{ flex: 1 }}>
              <PrimaryButton label="Đổi TK" onPress={onOpenLogin} variant="outline" compact />
            </View>
            <View style={{ flex: 1 }}>
              <PrimaryButton label="Đăng xuất" onPress={() => void onSignOut()} variant="danger" compact />
            </View>
          </View>
        </View>

        <View style={{ gap: SPACING.sm }}>
          <PrimaryButton label="Quyền riêng tư" variant="outline"
            onPress={() => void Linking.openURL('https://arenapulse.online/privacy-policy.html')} />
          <PrimaryButton label="Yêu cầu xóa tài khoản" variant="outline"
            disabled={deletionBusy} onPress={requestDeletion} />
        </View>

        {notice ? (
          <View style={styles.noticeBox}>
            <Text style={styles.noticeText}>{notice}</Text>
          </View>
        ) : null}
        {error ? (
          <View style={styles.errorBox}>
            <Text style={styles.errorText}>{error}</Text>
          </View>
        ) : null}

        {subTab === 'PROFILE' && profile ? (
          <View style={styles.card}>
            <Text style={styles.cardTitle}>Thông tin cá nhân &amp; Xác thực</Text>
            <Text style={styles.label}>Họ</Text>
            <TextInput value={lastName} onChangeText={setLastName} style={styles.input} />
            <Text style={styles.label}>Tên</Text>
            <TextInput value={firstName} onChangeText={setFirstName} style={styles.input} />
            <Text style={styles.label}>Email {verifiedEmailIsCurrent ? '✓ Đã xác thực' : '(Bắt buộc xác thực)'}</Text>
            <TextInput
              value={email}
              onChangeText={value => { setEmail(value); setOtpChallengeId(null); setOtpCode(''); }}
              autoCapitalize="none"
              keyboardType="email-address"
              style={styles.input}
            />
            <Text style={styles.muted}>Email phải được xác thực trước khi đặt sân. Lưu email mới trước khi gửi OTP.</Text>
            {emailChangedFromSaved ? (
              <>
                <Text style={styles.label}>Mật khẩu hiện tại để đổi email đăng nhập</Text>
                <TextInput value={emailChangePassword} onChangeText={setEmailChangePassword}
                  secureTextEntry autoCapitalize="none" style={styles.input} />
              </>
            ) : null}
            <Text style={styles.label}>Số điện thoại {verifiedPhoneIsCurrent ? '✓ Đã xác thực' : '(không bắt buộc xác thực)'}</Text>
            <TextInput
              value={phone}
              onChangeText={value => { setPhone(value); setOtpChallengeId(null); setOtpCode(''); }}
              keyboardType="phone-pad"
              style={styles.input}
            />
            <Text style={styles.muted}>Bạn có thể nhập hoặc sửa số điện thoại; hãy lưu trước khi gửi OTP SĐT.</Text>

            <PrimaryButton label="Lưu hồ sơ" onPress={() => void handleSaveProfile()} variant="forest" />

            <View style={styles.btnRow}>
              {!verifiedEmailIsCurrent ? (
                <View style={{ flex: 1 }}>
                  <PrimaryButton
                    label="Xác thực Email OTP"
                    onPress={() => void handleRequestOtp('EMAIL')}
                    variant="outline"
                    compact
                    disabled={emailChangedFromSaved || !email.trim()}
                  />
                  {!emailMatchesSaved ? <Text style={styles.muted}>Lưu email mới trước khi xác thực.</Text> : null}
                </View>
              ) : null}
              {!verifiedPhoneIsCurrent && phone.trim().length > 0 ? (
                <View style={{ flex: 1 }}>
                  <PrimaryButton
                    label="Xác thực SĐT OTP"
                    onPress={() => void handleRequestOtp('PHONE')}
                    variant="outline"
                    compact
                    disabled={!verifiedEmailIsCurrent || !phoneMatchesSaved}
                  />
                  {!verifiedEmailIsCurrent ? <Text style={styles.muted}>Xác thực email trước khi xác thực SĐT.</Text> : null}
                  {!phoneMatchesSaved ? <Text style={styles.muted}>Lưu số điện thoại mới trước khi xác thực.</Text> : null}
                </View>
              ) : null}
            </View>

            {otpChallengeId ? (
              <View style={styles.otpBox}>
                <Text style={styles.label}>Nhập mã OTP 6 số</Text>
                <TextInput
                  value={otpCode}
                  onChangeText={setOtpCode}
                  keyboardType="numeric"
                  placeholder="123456"
                  style={styles.input}
                />
                <PrimaryButton label="Xác nhận OTP" onPress={() => void handleVerifyOtp()} variant="forest" compact />
              </View>
            ) : null}
          </View>
        ) : null}

        {subTab === 'NOTIFICATIONS' ? (
          <View style={styles.card}>
            <View style={styles.rowBetween}>
              <Text style={styles.cardTitle}>Thông báo cá nhân ({unreadCount} chưa đọc)</Text>
              {unreadCount > 0 ? (
                <Pressable
                  onPress={async () => {
                    await mobileApiClient.markAllNotificationsRead();
                    await loadAccount();
                    onNotificationsUpdated();
                  }}
                >
                  <Text style={styles.linkText}>Đọc tất cả</Text>
                </Pressable>
              ) : null}
            </View>

            {notifications.length === 0 ? (
              <Text style={styles.muted}>Chưa có thông báo cá nhân nào.</Text>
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
                  <Text style={styles.notifTitle}>{n.title}</Text>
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
              <Text style={styles.cardTitle}>Tùy chọn nhận vé &amp; thông báo</Text>
              <View style={styles.rowBetween}>
                <Text style={styles.label}>Gửi vé QR qua Email</Text>
                <Switch
                  value={profile.emailTicketEnabled}
                  onValueChange={(v) => void handleTogglePreference('emailTicketEnabled', v)}
                />
              </View>
              <View style={styles.rowBetween}>
                <Text style={styles.label}>Gửi biên nhận thanh toán</Text>
                <Switch
                  value={profile.emailReceiptEnabled}
                  onValueChange={(v) => void handleTogglePreference('emailReceiptEnabled', v)}
                />
              </View>
              <View style={styles.rowBetween}>
                <Text style={styles.label}>Thông báo trong ứng dụng</Text>
                <Switch
                  value={profile.inAppNotificationsEnabled}
                  onValueChange={(v) => void handleTogglePreference('inAppNotificationsEnabled', v)}
                />
              </View>
            </View>

            <View style={styles.card}>
              <Text style={styles.cardTitle}>Đổi mật khẩu</Text>
              <TextInput
                value={currentPassword}
                onChangeText={setCurrentPassword}
                placeholder="Mật khẩu hiện tại"
                secureTextEntry
                style={styles.input}
              />
              <TextInput
                value={newPassword}
                onChangeText={setNewPassword}
                placeholder="Mật khẩu mới (tối thiểu 8 ký tự)"
                secureTextEntry
                style={styles.input}
              />
              <PrimaryButton label="Cập nhật mật khẩu" onPress={() => void handleChangePassword()} variant="ink" />
            </View>
          </>
        ) : null}

        {subTab === 'RBAC' ? (
          <View style={styles.card}>
            <Text style={styles.cardTitle}>Vai trò được cấp cho tài khoản</Text>
            {session.roles.map((grant, idx) => {
              const isCurrent = grant.roleCode === activeRole;
              return (
                <Pressable
                  key={`${grant.roleCode}-${grant.tenantId ?? idx}`}
                  onPress={() => void onSwitchRole(grant.roleCode)}
                  style={[styles.matrixRow, isCurrent && styles.matrixRowActive]}
                >
                  <Text style={styles.matrixRole}>
                    {grant.roleCode} • {ROLE_MATRIX[grant.roleCode]?.displayName}
                  </Text>
                  <Text style={styles.matrixSub}>
                    Phạm vi: {grant.scope}
                    {grant.tenantId ? ` (${grant.tenantId.slice(0, 8)})` : ''}
                    {isCurrent ? ' • Đang chọn' : ' • Chạm để chuyển'}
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
  subTabsBar: {
    flexGrow: 0,
    backgroundColor: COLORS.white,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  subTabsContent: { paddingHorizontal: SPACING.lg, paddingVertical: SPACING.sm, gap: SPACING.sm },
  content: { padding: SPACING.lg, gap: SPACING.md, paddingBottom: 36 },
  accountCard: {
    backgroundColor: COLORS.forestDark,
    borderRadius: RADII.xxl,
    padding: SPACING.xl,
    gap: SPACING.sm,
  },
  accountTag: { fontSize: 10.5, fontWeight: '800', color: COLORS.mint },
  accountName: { ...TYPOGRAPHY.screenTitle, color: COLORS.white },
  accountSub: { fontSize: 12.5, color: 'rgba(255,255,255,0.8)', lineHeight: 18 },
  btnRow: { flexDirection: 'row', gap: SPACING.sm, marginTop: 4 },
  card: {
    backgroundColor: COLORS.white,
    borderRadius: RADII.xl,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: SPACING.lg,
    gap: SPACING.sm,
  },
  cardTitle: { ...TYPOGRAPHY.sectionTitle, color: COLORS.ink },
  label: { fontSize: 12, fontWeight: '600', color: COLORS.ink },
  muted: { fontSize: 12.5, color: COLORS.muted },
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
  otpBox: { gap: SPACING.sm, marginTop: 6, paddingTop: 8, borderTopWidth: 1, borderTopColor: COLORS.borderLight },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  linkText: { fontSize: 12, fontWeight: '700', color: COLORS.sky },
  notifItem: {
    padding: SPACING.md,
    borderRadius: RADII.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    gap: 3,
  },
  notifUnread: { backgroundColor: COLORS.forestSoft, borderColor: '#CBE3D3' },
  notifTitle: { fontSize: 13, fontWeight: '700', color: COLORS.ink },
  notifBody: { fontSize: 12, color: COLORS.muted },
  notifTime: { fontSize: 10.5, color: COLORS.subtleText },
  matrixRow: {
    padding: SPACING.md,
    borderRadius: RADII.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    gap: 3,
  },
  matrixRowActive: { backgroundColor: COLORS.forestSoft, borderColor: COLORS.forest },
  matrixRole: { fontSize: 13, fontWeight: '700', color: COLORS.ink },
  matrixSub: { fontSize: 11.5, color: COLORS.muted },
  noticeBox: { backgroundColor: COLORS.successBg, borderRadius: RADII.md, padding: SPACING.md },
  noticeText: { fontSize: 12.5, color: COLORS.forest, fontWeight: '600' },
  errorBox: { backgroundColor: COLORS.dangerBg, borderRadius: RADII.md, padding: SPACING.md },
  errorText: { fontSize: 12.5, color: COLORS.danger, fontWeight: '600' },
});

