import type { CountryCode } from 'libphonenumber-js/max';
import { InternationalPhoneInput } from '@shared/components/ui/InternationalPhoneInput';
import { contactNameError, contactPhoneCountry, normalizedContactPhone } from '@shared/utils/contactDetails';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Bell,
  CalendarClock,
  CheckCheck,
  CheckCircle2,
  KeyRound,
  Lock,
  Mail,
  MapPin,
  Phone,
  QrCode,
  Receipt,
  Send,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Ticket,
  UserCheck,
  XCircle,
} from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import type {
  AccountNotificationItem,
  AccountProfile,
  AccountTabId,
  AccountVerificationChallenge,
  AuthSession,
  CancelBookingResult,
  MyTicketRecord,
} from '@shared/types/marketplace';
import { formatSlotWindow, formatVnd, marketplaceApi } from '@shared/api/marketplaceApi';
import { PaymentMethodLogo } from '@shared/components/ui/PaymentMethodLogo';
import { ActionButton } from '@shared/components/ui/FairwayControls';
import { PersonalIdentityKycCard } from '../components/PersonalIdentityKycCard';

interface AccountCenterPageProps {
  session: AuthSession;
  initialTab?: AccountTabId;
  onSelectTab?: (tab: AccountTabId) => void;
  onSessionUpdated: (patch: Partial<AuthSession>) => void;
  onLogout: () => void;
  onBackToCourts: () => void;
}

const TAB_ITEMS: Array<{ id: AccountTabId; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'PAYMENTS', label: 'Lịch sử thanh toán', icon: Receipt },
  { id: 'BOOKINGS', label: 'Lịch sử thuê sân & Vé QR', icon: Ticket },
  { id: 'NOTIFICATIONS', label: 'Thông báo riêng', icon: Bell },
  { id: 'PROFILE', label: 'Hồ sơ & Xác thực', icon: UserCheck },
  { id: 'SETTINGS', label: 'Cài đặt & Bảo mật', icon: Settings },
];

const STATUS_META: Record<string, { label: string; badgeClass: string }> = {
  CONFIRMED: { label: 'Đã xác nhận', badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  COMPLETED: { label: 'Đã nhận sân', badgeClass: 'bg-sky-50 text-sky-700 border-sky-200' },
  HELD: { label: 'Đang giữ sân', badgeClass: 'bg-amber-50 text-amber-800 border-amber-200' },
  CANCELLED: { label: 'Đã hủy', badgeClass: 'bg-rose-50 text-rose-700 border-rose-200' },
  EXPIRED: { label: 'Đã hết hạn', badgeClass: 'bg-neutral-100 text-neutral-600 border-neutral-200' },
  NO_SHOW: { label: 'Không nhận sân', badgeClass: 'bg-rose-50 text-rose-700 border-rose-200' },
};

const NOTIFICATION_CATEGORY_LABEL: Record<string, string> = {
  TICKET_QR: 'Vé QR & Sân',
  PAYMENT: 'Thanh toán',
  HOLD_TIMER: 'Giữ chỗ',
  BOOKING_CANCEL: 'Hủy & Hoàn tiền',
  ACCOUNT_VERIFY: 'Xác thực OTP',
  SECURITY: 'Bảo mật',
};

function formatDateTimeVi(iso?: string | null): string {
  if (!iso) return '—';
  return new Date(iso).toLocaleString('vi-VN', {
    hour: '2-digit',
    minute: '2-digit',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
}

export const AccountCenterPage: React.FC<AccountCenterPageProps> = ({
  session,
  initialTab = 'PAYMENTS',
  onSelectTab,
  onSessionUpdated,
  onLogout,
  onBackToCourts,
}) => {
  const [activeTab, setActiveTab] = useState<AccountTabId>(initialTab);
  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab]);

  const changeTab = (next: AccountTabId) => {
    setActiveTab(next);
    onSelectTab?.(next);
  };

  // Profile & Verification state
  const [profile, setProfile] = useState<AccountProfile | null>(null);
  const [profileLoading, setProfileLoading] = useState(true);
  const [profileError, setProfileError] = useState<string | null>(null);

  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [phoneCountry, setPhoneCountry] = useState<CountryCode>('VN');
  const [emailChangePassword, setEmailChangePassword] = useState('');
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileNotice, setProfileNotice] = useState<string | null>(null);

  // Separate OTP Verification states for Email & Phone
  const [emailChallenge, setEmailChallenge] = useState<AccountVerificationChallenge | null>(null);
  const [emailOtpInput, setEmailOtpInput] = useState('');
  const [emailBusy, setEmailBusy] = useState(false);

  const [phoneChallenge, setPhoneChallenge] = useState<AccountVerificationChallenge | null>(null);
  const [phoneOtpInput, setPhoneOtpInput] = useState('');
  const [phoneBusy, setPhoneBusy] = useState(false);
  const [otpFeedback, setOtpFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Settings & Password state
  const [emailTicketEnabled, setEmailTicketEnabled] = useState(true);
  const [emailReceiptEnabled, setEmailReceiptEnabled] = useState(true);
  const [inAppNotificationsEnabled, setInAppNotificationsEnabled] = useState(true);
  const [defaultCheckinNote, setDefaultCheckinNote] = useState('');
  const [savingSettings, setSavingSettings] = useState(false);
  const [settingsNotice, setSettingsNotice] = useState<string | null>(null);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [revokeOtherSessions, setRevokeOtherSessions] = useState(true);
  const [passwordBusy, setPasswordBusy] = useState(false);
  const [passwordFeedback, setPasswordFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Payments History state
  const [payments, setPayments] = useState<MyTicketRecord[]>([]);
  const [paymentsLoading, setPaymentsLoading] = useState(true);
  const [paymentFilter, setPaymentFilter] = useState<'ALL' | 'CONFIRMED' | 'HELD' | 'CANCELLED'>('ALL');
  const [paymentsPage, setPaymentsPage] = useState(0);

  // Bookings History + QR state
  const [bookings, setBookings] = useState<MyTicketRecord[]>([]);
  const [bookingsLoading, setBookingsLoading] = useState(true);
  const [bookingFilter, setBookingFilter] = useState<'ALL' | 'CONFIRMED' | 'HELD' | 'COMPLETED' | 'CANCELLED'>('ALL');
  const [selectedBookingId, setSelectedBookingId] = useState<string | null>(null);
  const [resendEmailInput, setResendEmailInput] = useState('');
  const [bookingActionBusy, setBookingActionBusy] = useState(false);
  const [bookingActionNotice, setBookingActionNotice] = useState<string | null>(null);
  const [lastCancelReceipt, setLastCancelReceipt] = useState<CancelBookingResult | null>(null);

  // Personal Notifications state
  const [notifications, setNotifications] = useState<AccountNotificationItem[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [notifLoading, setNotifLoading] = useState(true);
  const [unreadOnly, setUnreadOnly] = useState(false);

  const hydrateProfileFields = useCallback((p: AccountProfile) => {
    setProfile(p);
    setFirstName(p.firstName);
    setLastName(p.lastName);
    setEmail(p.email);
    setPhone(p.phone ?? '');
    setPhoneCountry(contactPhoneCountry(p.phone));
    setResendEmailInput((prev) => prev || p.email);
    setEmailTicketEnabled(p.emailTicketEnabled);
    setEmailReceiptEnabled(p.emailReceiptEnabled);
    setInAppNotificationsEnabled(p.inAppNotificationsEnabled);
    setDefaultCheckinNote(p.defaultCheckinNote ?? '');
  }, []);

  const loadNotifications = useCallback(async (onlyUnread = unreadOnly) => {
    setNotifLoading(true);
    try {
      const feed = await marketplaceApi.getAccountNotifications(onlyUnread, 0, 50);
      setNotifications(feed.items);
      setUnreadCount(feed.unreadCount);
    } finally {
      setNotifLoading(false);
    }
  }, [unreadOnly]);

  const loadBookingsAndPayments = useCallback(async () => {
    setPaymentsLoading(true);
    setBookingsLoading(true);
    try {
      const [payRows, bookRows] = await Promise.all([
        marketplaceApi.getPaymentHistory(paymentsPage, 25),
        marketplaceApi.getMyBookings(0, 50),
      ]);
      setPayments(payRows);
      setBookings(bookRows);
      setSelectedBookingId((prev) => prev ?? bookRows[0]?.reservationId ?? null);
    } finally {
      setPaymentsLoading(false);
      setBookingsLoading(false);
    }
  }, [paymentsPage]);

  useEffect(() => {
    let active = true;
    const ctrl = new AbortController();
    setProfileLoading(true);
    setProfileError(null);
    marketplaceApi.getAccountProfile(ctrl.signal)
      .then((p) => {
        if (!active) return;
        hydrateProfileFields(p);
      })
      .catch((err) => {
        if (active && !ctrl.signal.aborted) {
          setProfileError(err instanceof Error ? err.message : 'Chưa tải được hồ sơ tài khoản.');
        }
      })
      .finally(() => {
        if (active) setProfileLoading(false);
      });
    return () => {
      active = false;
      ctrl.abort();
    };
  }, [hydrateProfileFields, session.userId]);

  useEffect(() => {
    void loadBookingsAndPayments();
  }, [loadBookingsAndPayments]);

  useEffect(() => {
    void loadNotifications(unreadOnly);
  }, [loadNotifications, unreadOnly]);

  const filteredPayments = useMemo(() => {
    if (paymentFilter === 'ALL') return payments;
    if (paymentFilter === 'CANCELLED') {
      return payments.filter((p) => p.status === 'CANCELLED' || p.status === 'EXPIRED');
    }
    return payments.filter((p) => p.status === paymentFilter);
  }, [paymentFilter, payments]);

  const filteredBookings = useMemo(() => {
    if (bookingFilter === 'ALL') return bookings;
    return bookings.filter((b) => b.status === bookingFilter);
  }, [bookingFilter, bookings]);

  const selectedBooking = useMemo(
    () => filteredBookings.find((b) => b.reservationId === selectedBookingId) ?? filteredBookings[0] ?? null,
    [filteredBookings, selectedBookingId]
  );

  const emailChangedFromSaved = Boolean(
    profile && email.trim().toLowerCase() !== profile.email.trim().toLowerCase()
  );
  const emailMatchesSaved = Boolean(
    profile && email.trim().toLowerCase() === profile.email.trim().toLowerCase()
  );
  const verifiedEmailIsCurrent = Boolean(profile?.emailVerified && emailMatchesSaved);
  const phoneMatchesSaved = Boolean(profile && normalizedContactPhone(phone, phoneCountry)
    === normalizedContactPhone(profile.phone ?? '', contactPhoneCountry(profile.phone)));
  const verifiedPhoneIsCurrent = Boolean(profile?.phoneVerified && phoneMatchesSaved && phone.trim());

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setProfileNotice(null);
    setProfileError(null);
    setSavingProfile(true);
    try {
      const nameError = contactNameError(`${firstName} ${lastName}`);
      const normalizedPhone = phone.trim() ? normalizedContactPhone(phone, phoneCountry) : null;
      if (nameError) throw Error(nameError);
      if (phone.trim() && !normalizedPhone) throw Error('Số điện thoại chưa hợp lệ theo quốc gia đã chọn.');
      const updated = await marketplaceApi.updateAccountProfile({
        firstName: firstName.trim(),
        lastName: lastName.trim(),
        email: email.trim(),
        phone: normalizedPhone,
        currentPassword: emailChangedFromSaved ? emailChangePassword : undefined,
      });
      hydrateProfileFields(updated);
      setEmailChangePassword('');
      onSessionUpdated({
        fullName: `${updated.firstName} ${updated.lastName}`.trim(),
        email: updated.email,
      });
      setProfileNotice('Đã lưu thay đổi hồ sơ tài khoản.');
      void loadNotifications();
    } catch (err) {
      setProfileError(err instanceof Error ? err.message : 'Không thể cập nhật hồ sơ.');
    } finally {
      setSavingProfile(false);
    }
  };

  const handleRequestOtp = async (channel: 'EMAIL' | 'PHONE') => {
    setOtpFeedback(null);
    if (channel === 'EMAIL') setEmailBusy(true);
    else setPhoneBusy(true);
    try {
      const challenge = await marketplaceApi.requestAccountVerification(
        channel,
        channel === 'EMAIL' ? email : normalizedContactPhone(phone, phoneCountry) ?? phone
      );
      if (channel === 'EMAIL') {
        setEmailChallenge(challenge);
        setEmailOtpInput('');
      } else {
        setPhoneChallenge(challenge);
        setPhoneOtpInput('');
      }
      setOtpFeedback({ type: 'ok', text: challenge.deliveryMessage });
    } catch (err) {
      setOtpFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Không gửi được mã OTP xác thực.',
      });
    } finally {
      if (channel === 'EMAIL') setEmailBusy(false);
      else setPhoneBusy(false);
    }
  };

  const handleVerifyOtp = async (channel: 'EMAIL' | 'PHONE') => {
    const challenge = channel === 'EMAIL' ? emailChallenge : phoneChallenge;
    const code = channel === 'EMAIL' ? emailOtpInput : phoneOtpInput;
    if (!challenge || !/^\d{6}$/.test(code.trim())) {
      setOtpFeedback({ type: 'err', text: 'Vui lòng nhập đủ 6 chữ số OTP.' });
      return;
    }
    setOtpFeedback(null);
    if (channel === 'EMAIL') setEmailBusy(true);
    else setPhoneBusy(true);
    try {
      const updated = await marketplaceApi.verifyAccountOtp(challenge.challengeId, code.trim());
      hydrateProfileFields(updated);
      if (channel === 'EMAIL') {
        setEmailChallenge(null);
        setEmailOtpInput('');
      } else {
        setPhoneChallenge(null);
        setPhoneOtpInput('');
      }
      setOtpFeedback({
        type: 'ok',
        text: channel === 'EMAIL' ? 'Email đã được xác thực thành công.' : 'Số điện thoại đã được xác thực thành công.',
      });
      void loadNotifications();
    } catch (err) {
      setOtpFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Xác thực OTP chưa thành công.',
      });
    } finally {
      if (channel === 'EMAIL') setEmailBusy(false);
      else setPhoneBusy(false);
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSettingsNotice(null);
    setSavingSettings(true);
    try {
      const updated = await marketplaceApi.updateAccountSettings({
        emailTicketEnabled,
        emailReceiptEnabled,
        inAppNotificationsEnabled,
        defaultCheckinNote: defaultCheckinNote.trim() || null,
      });
      hydrateProfileFields(updated);
      setSettingsNotice('Đã lưu cài đặt thông báo & tùy chọn đặt sân.');
    } catch (err) {
      setSettingsNotice(err instanceof Error ? err.message : 'Chưa lưu được cài đặt.');
    } finally {
      setSavingSettings(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPasswordFeedback(null);
    if (newPassword !== confirmNewPassword) {
      setPasswordFeedback({ type: 'err', text: 'Mật khẩu mới xác nhận không khớp.' });
      return;
    }
    setPasswordBusy(true);
    try {
      const res = await marketplaceApi.changeAccountPassword({
        currentPassword,
        newPassword,
        revokeOtherSessions,
      });
      if (res.accessToken) {
        onSessionUpdated({ accessToken: res.accessToken });
      }
      setCurrentPassword('');
      setNewPassword('');
      setConfirmNewPassword('');
      setPasswordFeedback({ type: 'ok', text: res.message });
      void loadNotifications();
    } catch (err) {
      setPasswordFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Đổi mật khẩu không thành công.',
      });
    } finally {
      setPasswordBusy(false);
    }
  };

  const handleResendTicketEmail = async (booking: MyTicketRecord) => {
    const targetEmail = (resendEmailInput || booking.contactEmail || profile?.email || '').trim();
    if (!targetEmail) {
      setBookingActionNotice('Vui lòng nhập email nhận phiếu vé.');
      return;
    }
    setBookingActionBusy(true);
    setBookingActionNotice(null);
    try {
      const res = await marketplaceApi.resendQrTicketEmail(booking.reservationId, targetEmail);
      setBookingActionNotice(res.detailMessage);
    } catch (err) {
      setBookingActionNotice(err instanceof Error ? err.message : 'Chưa gửi lại được vé qua email.');
    } finally {
      setBookingActionBusy(false);
    }
  };

  const handleCancelBooking = async (booking: MyTicketRecord) => {
    setBookingActionBusy(true);
    setBookingActionNotice(null);
    setLastCancelReceipt(null);
    try {
      const res = await marketplaceApi.cancelBookingReservation(booking.reservationId, 'USER_CANCELLED_FROM_ACCOUNT');
      setLastCancelReceipt(res);
      setBookingActionNotice(
        res.refundAmount > 0
          ? `Đã hủy đặt sân. Khoản đủ điều kiện hoàn theo chính sách: ${formatVnd(res.refundAmount)}.`
          : 'Đã hủy lượt đặt sân và nhả lại lịch trống.'
      );
      await loadBookingsAndPayments();
      await loadNotifications();
      window.dispatchEvent(new CustomEvent('arenapulse:tickets-updated'));
    } catch (err) {
      setBookingActionNotice(err instanceof Error ? err.message : 'Không thể hủy đặt sân lúc này.');
    } finally {
      setBookingActionBusy(false);
    }
  };

  const [deletionOpen, setDeletionOpen] = useState(window.location.hash === '#privacy');
  const [deletionBusy, setDeletionBusy] = useState(false);
  const [deletionMessage, setDeletionMessage] = useState('');
  async function requestDeletion() {
    setDeletionBusy(true);
    setDeletionMessage('');
    try {
      const receipt = await marketplaceApi.requestAccountDeletion();
      setDeletionMessage(`Đã tiếp nhận yêu cầu xóa tài khoản. Mã yêu cầu ${receipt.id}.`);
    } catch (error) {
      setDeletionMessage(error instanceof Error ? error.message : 'Chưa gửi được yêu cầu. Vui lòng thử lại.');
    } finally {
      setDeletionBusy(false);
    }
  }

  return (
    <section className="mx-auto max-w-[1360px] px-4 sm:px-6 lg:px-10 py-6 sm:py-10 space-y-6">
      {/* Top Identity & Verification Banner */}
      <div className="rounded-[28px] border border-neutral-200/90 bg-white p-6 sm:p-8 shadow-xs">
        <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex items-start gap-4">
            <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-[#16422C] text-lg font-bold text-[#E7F7D4]">
              {session.fullName.split(' ').slice(-1)[0]?.slice(0, 2).toUpperCase() || 'AP'}
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-xl sm:text-2xl font-bold text-[#0F172A]">
                  Trung tâm Tài khoản • {profile ? `${profile.firstName} ${profile.lastName}` : session.fullName}
                </h1>
                <span className="rounded-full bg-[#F1F5F9] px-2.5 py-0.5 text-xs font-semibold text-neutral-600">
                  @{session.username}
                </span>
              </div>
              <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
                <span
                  className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 font-semibold ${
                    verifiedEmailIsCurrent
                      ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                      : 'border-amber-200 bg-amber-50 text-amber-800'
                  }`}
                >
                  {verifiedEmailIsCurrent ? <ShieldCheck className="h-3.5 w-3.5" /> : <ShieldAlert className="h-3.5 w-3.5" />}
                  {verifiedEmailIsCurrent ? 'Email đã xác thực' : 'Email chưa xác thực'}
                </span>
                <span
                  className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 font-semibold ${
                    verifiedPhoneIsCurrent
                      ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                      : 'border-amber-200 bg-amber-50 text-amber-800'
                  }`}
                >
                  {verifiedPhoneIsCurrent ? <ShieldCheck className="h-3.5 w-3.5" /> : <ShieldAlert className="h-3.5 w-3.5" />}
                  {verifiedPhoneIsCurrent ? 'SĐT đã xác thực' : 'SĐT chưa xác thực'}
                </span>
                <span className="inline-flex items-center gap-1.5 rounded-full border border-[#0E4F7E]/20 bg-[#0E4F7E]/5 px-2.5 py-1 font-semibold text-[#0E4F7E]">
                  <Bell className="h-3.5 w-3.5" />
                  {unreadCount} thông báo mới
                </span>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <ActionButton variant="outline" size="sm" onClick={onBackToCourts}>
              <ArrowLeft className="h-4 w-4" />
              Quay lại Thuê sân
            </ActionButton>
            <button
              type="button"
              onClick={onLogout}
              className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-100 transition cursor-pointer"
            >
              Đăng xuất
            </button>
          </div>
        </div>

        <details id="privacy" open={deletionOpen} onToggle={event => setDeletionOpen(event.currentTarget.open)}
          className="mt-4 rounded-xl border border-neutral-200 px-4 py-3 text-sm">
          <summary className="cursor-pointer font-semibold">Quyền riêng tư và xóa tài khoản</summary>
          <p className="mt-2 text-neutral-600">Yêu cầu được gửi để xử lý dữ liệu thuộc tài khoản đang đăng nhập.
            ArenaPulse có thể phải giữ chứng từ hoặc hồ sơ liên quan theo nghĩa vụ pháp lý.</p>
          <div className="mt-3 flex flex-wrap items-center gap-3">
            <button type="button" onClick={() => void requestDeletion()} disabled={deletionBusy}
              className="rounded-lg border border-rose-200 px-3 py-2 font-semibold text-rose-700 disabled:opacity-50">
              Gửi yêu cầu xóa tài khoản
            </button>
            <a className="underline" href="/privacy-policy.html">Chính sách quyền riêng tư</a>
          </div>
          {deletionMessage && <p role="status" className="mt-2 break-words">{deletionMessage}</p>}
        </details>

        {/* 5 Module Tab Bar */}
        <div className="mt-6 flex flex-wrap gap-2 border-t border-neutral-100 pt-5">
          {TAB_ITEMS.map(({ id, label, icon: Icon }) => {
            const active = activeTab === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => changeTab(id)}
                className={`inline-flex items-center gap-2 rounded-2xl px-4 py-2.5 text-xs sm:text-sm font-semibold transition cursor-pointer ${
                  active
                    ? 'bg-[#16422C] text-white shadow-sm'
                    : 'bg-[#F8FAFC] text-neutral-700 border border-neutral-200/80 hover:border-[#16422C]/40'
                }`}
              >
                <Icon className="h-4 w-4" />
                <span>{label}</span>
                {id === 'NOTIFICATIONS' && unreadCount > 0 && (
                  <span
                    className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold ${
                      active ? 'bg-[#E7F7D4] text-[#16422C]' : 'bg-rose-500 text-white'
                    }`}
                  >
                    {unreadCount}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* TAB 1: LỊCH SỬ THANH TOÁN */}
      {activeTab === 'PAYMENTS' && (
        <div className="rounded-[28px] border border-neutral-200/90 bg-white p-6 sm:p-7 shadow-xs space-y-5">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="text-lg font-bold text-[#0F172A]">Lịch sử thanh toán</h2>
              <p className="text-xs text-neutral-500 mt-0.5">
                Chỉ hiển thị giao dịch đã ghi nhận trên hệ thống (số tiền thực thu qua cổng, tiền còn trả tại sân và mã đối soát).
              </p>
            </div>
            <div className="flex flex-wrap gap-1.5 text-xs">
              {(
                [
                  ['ALL', 'Tất cả'],
                  ['CONFIRMED', 'Đã xác nhận'],
                  ['HELD', 'Đang chờ thanh toán'],
                  ['CANCELLED', 'Đã hủy / Hết hạn'],
                ] as const
              ).map(([code, label]) => (
                <button
                  key={code}
                  type="button"
                  onClick={() => setPaymentFilter(code)}
                  className={`rounded-xl px-3 py-1.5 font-semibold cursor-pointer transition ${
                    paymentFilter === code
                      ? 'bg-[#0F172A] text-white'
                      : 'bg-[#F8FAFC] text-neutral-600 border border-neutral-200 hover:border-neutral-300'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {paymentsLoading ? (
            <p className="text-sm text-neutral-500">Đang tải lịch sử thanh toán…</p>
          ) : filteredPayments.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-neutral-200 bg-[#F8FAFC] p-8 text-center text-sm text-neutral-500">
              Chưa có giao dịch thanh toán nào phù hợp với bộ lọc.
            </div>
          ) : (
            <div className="space-y-3">
              {filteredPayments.map((tx) => {
                const meta = STATUS_META[tx.status] ?? {
                  label: tx.status,
                  badgeClass: 'bg-neutral-100 text-neutral-700 border-neutral-200',
                };
                return (
                  <div
                    key={tx.reservationId}
                    className="flex flex-col gap-4 rounded-2xl border border-neutral-200/80 bg-[#F8FAFC] p-4 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="flex items-start gap-3.5 min-w-0">
                      <PaymentMethodLogo code={tx.paymentProvider} size={36} decorative={false} />
                      <div className="min-w-0 space-y-1">
                        <div className="font-bold text-sm text-[#0F172A] truncate">
                          {tx.groupName} • {tx.unitNumber}
                        </div>
                        <div className="text-xs text-neutral-600">{tx.venueName}</div>
                        <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-neutral-500">
                          <span>Ca chơi: {formatSlotWindow(tx.slotStart, tx.slotEnd)}</span>
                          {tx.providerReference && (
                            <span className="font-mono text-[#0E4F7E]">Mã GD: {tx.providerReference}</span>
                          )}
                          {tx.paidAt && <span>Xác thực lúc: {formatDateTimeVi(tx.paidAt)}</span>}
                        </div>
                      </div>
                    </div>

                    <div className="flex sm:flex-col items-end justify-between gap-2 shrink-0">
                      <div className="text-right">
                        <div className="text-base font-bold tabular-nums text-[#0F172A]">
                          {formatVnd(tx.paidOnlineAmount)}
                        </div>
                        <div className="text-[11px] text-neutral-500">
                          Tổng đơn {formatVnd(tx.lockedPrice)} • Tại sân {formatVnd(tx.remainingAtVenue)}
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className={`rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${meta.badgeClass}`}>
                          {meta.label}
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedBookingId(tx.reservationId);
                            changeTab('BOOKINGS');
                          }}
                          className="text-xs font-semibold text-[#16422C] underline cursor-pointer"
                        >
                          Chi tiết &amp; QR
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {(paymentsPage > 0 || payments.length === 25) && (
            <div className="flex items-center justify-between text-xs pt-2">
              <ActionButton
                variant="outline"
                size="sm"
                disabled={paymentsPage === 0}
                onClick={() => setPaymentsPage((p) => Math.max(0, p - 1))}
              >
                Trang trước
              </ActionButton>
              <span className="font-semibold text-neutral-600">Trang {paymentsPage + 1}</span>
              <ActionButton
                variant="outline"
                size="sm"
                disabled={payments.length < 25}
                onClick={() => setPaymentsPage((p) => p + 1)}
              >
                Trang sau
              </ActionButton>
            </div>
          )}
        </div>
      )}

      {/* TAB 2: LỊCH SỬ THUÊ SÂN & VÉ QR */}
      {activeTab === 'BOOKINGS' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="lg:col-span-7 rounded-[28px] border border-neutral-200/90 bg-white p-6 shadow-xs space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-lg font-bold text-[#0F172A]">Danh sách lịch đã đặt ({filteredBookings.length})</h2>
              <div className="flex flex-wrap gap-1.5 text-xs">
                {(
                  [
                    ['ALL', 'Tất cả'],
                    ['CONFIRMED', 'Đã xác nhận'],
                    ['HELD', 'Đang giữ'],
                    ['COMPLETED', 'Hoàn tất'],
                    ['CANCELLED', 'Đã hủy'],
                  ] as const
                ).map(([code, label]) => (
                  <button
                    key={code}
                    type="button"
                    onClick={() => setBookingFilter(code)}
                    className={`rounded-xl px-2.5 py-1.5 font-semibold cursor-pointer transition ${
                      bookingFilter === code
                        ? 'bg-[#16422C] text-white'
                        : 'bg-[#F8FAFC] text-neutral-600 border border-neutral-200'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            {bookingsLoading ? (
              <p className="text-sm text-neutral-500">Đang tải danh sách lịch thuê sân…</p>
            ) : filteredBookings.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-neutral-200 bg-[#F8FAFC] p-8 text-center text-sm text-neutral-500">
                Chưa có đơn đặt sân nào trong mục này.
              </div>
            ) : (
              <div className="space-y-2.5 max-h-[640px] overflow-y-auto pr-1">
                {filteredBookings.map((item) => {
                  const active = selectedBooking?.reservationId === item.reservationId;
                  const meta = STATUS_META[item.status] ?? {
                    label: item.status,
                    badgeClass: 'bg-neutral-100 text-neutral-700 border-neutral-200',
                  };
                  return (
                    <button
                      key={item.reservationId}
                      type="button"
                      onClick={() => {
                        setSelectedBookingId(item.reservationId);
                        setBookingActionNotice(null);
                        setLastCancelReceipt(null);
                      }}
                      className={`w-full rounded-2xl border p-4 text-left transition cursor-pointer ${
                        active
                          ? 'border-[#16422C] bg-[#F4F8F4] ring-1 ring-[#16422C]/20'
                          : 'border-neutral-200/80 bg-[#F8FAFC] hover:border-neutral-300'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0 space-y-1">
                          <div className="font-bold text-sm text-[#0F172A] truncate">
                            {item.groupName} • {item.unitNumber}
                          </div>
                          <div className="text-xs text-neutral-600 truncate">{item.venueName}</div>
                          <div className="inline-flex items-center gap-1.5 text-xs text-neutral-500">
                            <CalendarClock className="h-3.5 w-3.5" />
                            {formatSlotWindow(item.slotStart, item.slotEnd)}
                          </div>
                        </div>
                        <div className="text-right shrink-0 space-y-1">
                          <span className={`inline-block rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${meta.badgeClass}`}>
                            {meta.label}
                          </span>
                          <div className="text-xs font-bold tabular-nums text-[#0F172A]">
                            {formatVnd(item.lockedPrice)}
                          </div>
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Detailed Booking + QR Panel */}
          <div className="lg:col-span-5 rounded-[28px] border border-neutral-200/90 bg-white p-6 shadow-xs space-y-4">
            <h3 className="text-base font-bold text-[#0F172A]">Chi tiết đơn thuê sân &amp; Mã QR</h3>
            {!selectedBooking ? (
              <p className="text-sm text-neutral-500">Chọn một lịch đặt sân bên trái để xem chi tiết và mã QR check-in.</p>
            ) : (
              <div className="space-y-4 text-xs">
                <div className="rounded-2xl bg-[#F8FAFC] border border-neutral-200/70 p-4 space-y-2">
                  <div className="text-sm font-bold text-[#16422C]">
                    {selectedBooking.groupName} — Sân {selectedBooking.unitNumber}
                  </div>
                  <div className="text-neutral-600">{selectedBooking.venueName}</div>
                  {selectedBooking.venueAddress && (
                    <div className="flex items-start gap-1.5 text-neutral-500">
                      <MapPin className="h-3.5 w-3.5 shrink-0 mt-0.5" />
                      <span>{selectedBooking.venueAddress}</span>
                    </div>
                  )}
                  <div className="pt-2 border-t border-neutral-200/70 grid grid-cols-2 gap-2">
                    <div>
                      <span className="text-neutral-500 block">Khung giờ</span>
                      <strong className="text-[#0F172A]">{formatSlotWindow(selectedBooking.slotStart, selectedBooking.slotEnd)}</strong>
                    </div>
                    <div>
                      <span className="text-neutral-500 block">Hình thức nhận sân</span>
                      <strong className="text-[#0F172A]">{selectedBooking.checkinMode}</strong>
                    </div>
                    <div>
                      <span className="text-neutral-500 block">Tổng tiền ca</span>
                      <strong className="text-[#0F172A] tabular-nums">{formatVnd(selectedBooking.lockedPrice)}</strong>
                    </div>
                    <div>
                      <span className="text-neutral-500 block">Đã thanh toán online</span>
                      <strong className="text-emerald-700 tabular-nums">{formatVnd(selectedBooking.paidOnlineAmount)}</strong>
                    </div>
                    <div>
                      <span className="text-neutral-500 block">Mức cọc quy định</span>
                      <strong className="text-[#0F172A] tabular-nums">{formatVnd(selectedBooking.depositAmount)}</strong>
                    </div>
                    <div>
                      <span className="text-neutral-500 block">Còn trả tại sân</span>
                      <strong className="text-[#0E4F7E] tabular-nums">{formatVnd(selectedBooking.remainingAtVenue)}</strong>
                    </div>
                  </div>
                </div>

                {(['COMPLETED', 'NO_SHOW', 'CANCELLED'].includes(selectedBooking.status) ||
                  (selectedBooking.status === 'CONFIRMED' && Date.parse(selectedBooking.slotEnd ?? '') < Date.now())) && (
                  <button className="rounded-xl border px-4 py-2" onClick={async () => {
                    const reason = window.prompt('Mô tả vấn đề để yêu cầu tạm giữ khoản quyết toán');
                    if (!reason?.trim()) return;
                    try {
                      await marketplaceApi.openSettlementDispute(selectedBooking.reservationId, reason);
                      setBookingActionNotice('Đã ghi nhận khiếu nại.');
                    } catch (error) { setBookingActionNotice(error instanceof Error ? error.message : 'Chưa gửi được khiếu nại.'); }
                  }}>Khiếu nại quyết toán ca sân</button>
                )}
                {selectedBooking.status === 'CONFIRMED' && (selectedBooking.qrToken || selectedBooking.checkinPinCode) ? (
                  <div className="rounded-2xl border border-[#16422C]/25 bg-[#F4F8F4] p-4 flex flex-col sm:flex-row items-center gap-4">
                    {selectedBooking.qrToken ? (
                      <div className="rounded-2xl bg-white p-2.5 border border-neutral-200 shrink-0">
                        <QRCodeSVG value={selectedBooking.qrToken} size={132} marginSize={1} />
                      </div>
                    ) : (
                      <div className="flex h-24 w-24 items-center justify-center rounded-2xl bg-white border border-neutral-200 text-[#0E4F7E]">
                        <QrCode className="h-10 w-10" />
                      </div>
                    )}
                    <div className="space-y-1.5 min-w-0">
                      <div className="text-sm font-bold text-[#16422C]">Vé nhận sân hợp lệ (dùng 1 lần)</div>
                      {selectedBooking.checkinPinCode && (
                        <div className="font-mono text-sm font-bold text-[#0E4F7E]">
                          PIN quầy: {selectedBooking.checkinPinCode}
                        </div>
                      )}
                      {selectedBooking.qrExpiresAt && (
                        <div className="text-neutral-600">
                          Hiệu lực tới: {formatDateTimeVi(selectedBooking.qrExpiresAt)}
                        </div>
                      )}
                      <div className="text-neutral-500 font-mono truncate">
                        Mã đơn: {selectedBooking.reservationId}
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="rounded-2xl border border-neutral-200 bg-neutral-50 p-3.5 text-neutral-600">
                    Mã QR check-in chỉ được phát hành khi đơn ở trạng thái <strong>CONFIRMED</strong> (đã xác nhận cọc hoặc ca không yêu cầu cọc).
                  </div>
                )}

                {selectedBooking.status === 'CONFIRMED' && (
                  <div className="flex flex-col sm:flex-row gap-2">
                    <input
                      type="email"
                      value={resendEmailInput}
                      onChange={(e) => setResendEmailInput(e.target.value)}
                      placeholder="Email nhận lại vé QR"
                      className="flex-1 rounded-xl border border-neutral-200 bg-[#F8F9FA] px-3 py-2 text-xs text-[#0F172A]"
                    />
                    <ActionButton
                      variant="forest"
                      size="sm"
                      disabled={bookingActionBusy}
                      onClick={() => void handleResendTicketEmail(selectedBooking)}
                    >
                      <Send className="h-3.5 w-3.5" />
                      Gửi lại vé Email
                    </ActionButton>
                  </div>
                )}

                {(selectedBooking.status === 'HELD' || selectedBooking.status === 'CONFIRMED') && (
                  <div className="pt-2 border-t border-neutral-100 flex items-center justify-between gap-2">
                    <span className="text-neutral-500">Hủy ca đặt sẽ tính hoàn cọc theo mốc giờ còn lại.</span>
                    <button
                      type="button"
                      disabled={bookingActionBusy}
                      onClick={() => void handleCancelBooking(selectedBooking)}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 font-semibold text-rose-700 hover:bg-rose-100 cursor-pointer disabled:opacity-50"
                    >
                      <XCircle className="h-3.5 w-3.5" />
                      Hủy đặt sân
                    </button>
                  </div>
                )}

                {bookingActionNotice && (
                  <p className="rounded-xl border border-[#16422C]/20 bg-[#F4F8F4] px-3 py-2 text-xs font-medium text-[#16422C]">
                    {bookingActionNotice}
                  </p>
                )}
                {lastCancelReceipt && (
                  <div className="rounded-xl border border-neutral-200 bg-[#F8FAFC] px-3 py-2 text-[11px] text-neutral-600">
                    Mức hoàn áp dụng: <strong>{lastCancelReceipt.appliedRefundPercent}%</strong> • Hoàn lại:{' '}
                    <strong>{formatVnd(lastCancelReceipt.refundAmount)}</strong>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 3: DANH SÁCH THÔNG BÁO RIÊNG */}
      {activeTab === 'NOTIFICATIONS' && (
        <div className="rounded-[28px] border border-neutral-200/90 bg-white p-6 sm:p-7 shadow-xs space-y-5">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="text-lg font-bold text-[#0F172A]">Thông báo riêng của tài khoản</h2>
              <p className="text-xs text-neutral-500 mt-0.5">
                Cập nhật theo thời gian thực khi giữ chỗ, xác nhận thanh toán, cấp vé QR, hủy đơn hoặc thay đổi bảo mật.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <button
                type="button"
                onClick={() => setUnreadOnly(false)}
                className={`rounded-xl px-3 py-1.5 font-semibold cursor-pointer ${
                  !unreadOnly ? 'bg-[#0F172A] text-white' : 'bg-[#F8FAFC] border border-neutral-200 text-neutral-600'
                }`}
              >
                Tất cả
              </button>
              <button
                type="button"
                onClick={() => setUnreadOnly(true)}
                className={`rounded-xl px-3 py-1.5 font-semibold cursor-pointer ${
                  unreadOnly ? 'bg-[#0F172A] text-white' : 'bg-[#F8FAFC] border border-neutral-200 text-neutral-600'
                }`}
              >
                Chưa đọc ({unreadCount})
              </button>
              {unreadCount > 0 && (
                <ActionButton
                  variant="outline"
                  size="sm"
                  onClick={async () => {
                    await marketplaceApi.markAllAccountNotificationsRead();
                    await loadNotifications();
                  }}
                >
                  <CheckCheck className="h-3.5 w-3.5" />
                  Đánh dấu tất cả đã đọc
                </ActionButton>
              )}
            </div>
          </div>

          {notifLoading ? (
            <p className="text-sm text-neutral-500">Đang tải thông báo…</p>
          ) : notifications.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-neutral-200 bg-[#F8FAFC] p-8 text-center text-sm text-neutral-500">
              {unreadOnly ? 'Không có thông báo chưa đọc nào.' : 'Tài khoản chưa có thông báo riêng nào.'}
            </div>
          ) : (
            <div className="space-y-2.5">
              {notifications.map((n) => (
                <div
                  key={n.id}
                  className={`flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between rounded-2xl border p-4 transition ${
                    n.read
                      ? 'border-neutral-200/70 bg-[#F8FAFC]'
                      : 'border-[#16422C]/30 bg-[#F4F8F4]'
                  }`}
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      {!n.read && <span className="h-2 w-2 rounded-full bg-emerald-600" />}
                      <span className="rounded-full bg-white border border-neutral-200 px-2 py-0.5 text-[10px] font-bold text-[#0E4F7E]">
                        {NOTIFICATION_CATEGORY_LABEL[n.category] ?? n.category}
                      </span>
                      <span className="text-[11px] text-neutral-500">{formatDateTimeVi(n.createdAt)}</span>
                    </div>
                    <div className="text-sm font-bold text-[#0F172A]">{n.title}</div>
                    <p className="text-xs text-neutral-600">{n.body}</p>
                  </div>

                  <div className="flex items-center gap-2 shrink-0 text-xs">
                    {!n.read && (
                      <button
                        type="button"
                        onClick={async () => {
                          await marketplaceApi.markAccountNotificationRead(n.id);
                          await loadNotifications();
                        }}
                        className="rounded-xl border border-neutral-200 bg-white px-3 py-1.5 font-semibold text-neutral-700 hover:border-[#16422C] cursor-pointer"
                      >
                        Đã đọc
                      </button>
                    )}
                    {n.targetTab && (
                      <button
                        type="button"
                        onClick={async () => {
                          if (!n.read) {
                            await marketplaceApi.markAccountNotificationRead(n.id);
                            void loadNotifications();
                          }
                          if (n.reservationId) setSelectedBookingId(n.reservationId);
                          changeTab(n.targetTab!);
                        }}
                        className="rounded-xl bg-[#16422C] px-3 py-1.5 font-semibold text-white hover:bg-[#0F172A] cursor-pointer"
                      >
                        Mở chi tiết →
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 4: THÔNG TIN CHI TIẾT PROFILE + XÁC THỰC EMAIL & SĐT */}
      {activeTab === 'PROFILE' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <form
            onSubmit={handleSaveProfile}
            className="lg:col-span-6 rounded-[28px] border border-neutral-200/90 bg-white p-6 sm:p-7 shadow-xs space-y-4"
          >
            <h2 className="text-lg font-bold text-[#0F172A]">Thông tin cá nhân chi tiết</h2>
            {profileLoading ? (
              <p className="text-sm text-neutral-500">Đang tải hồ sơ…</p>
            ) : (
              <>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 text-xs">
                  <div>
                    <label className="mb-1 block font-semibold text-neutral-700">Họ &amp; Tên đệm *</label>
                    <input
                      type="text"
                      required
                      value={firstName}
                      onChange={(e) => setFirstName(e.target.value)}
                      className="w-full rounded-xl border border-neutral-200 bg-[#F8F9FA] px-3.5 py-2.5 text-sm text-[#0F172A]"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block font-semibold text-neutral-700">Tên *</label>
                    <input
                      type="text"
                      required
                      value={lastName}
                      onChange={(e) => setLastName(e.target.value)}
                      className="w-full rounded-xl border border-neutral-200 bg-[#F8F9FA] px-3.5 py-2.5 text-sm text-[#0F172A]"
                    />
                  </div>
                </div>

                <div className="text-xs">
                  <label className="mb-1 block font-semibold text-neutral-700">Email liên hệ &amp; nhận vé *</label>
                  <input
                    type="email"
                    autoComplete="email"
                    required
                    value={email}
                    disabled={profileLoading || savingProfile}
                    onChange={(e) => {
                      setEmail(e.target.value);
                      setEmailChallenge(null);
                      setEmailOtpInput('');
                    }}
                    className="w-full rounded-xl border border-neutral-200 bg-[#F8F9FA] px-3.5 py-2.5 text-sm text-[#0F172A]"
                  />
                  <p className="mt-1 text-[11px] text-neutral-500">
                    Email phải được xác thực trước khi đặt sân. Nếu đổi email, hãy lưu thông tin rồi xác thực địa chỉ mới.
                  </p>
                  {emailChangedFromSaved && (
                    <div className="mt-2 rounded-xl border border-amber-200 bg-amber-50 p-3 space-y-2">
                      <p className="text-amber-900 font-medium">
                        Đổi Email mới sẽ đặt lại trạng thái xác thực Email và yêu cầu xác nhận mật khẩu hiện tại.
                      </p>
                      <input
                        type="password"
                        required
                        placeholder="Nhập mật khẩu hiện tại để đổi Email"
                        value={emailChangePassword}
                        onChange={(e) => setEmailChangePassword(e.target.value)}
                        className="w-full rounded-lg border border-amber-300 bg-white px-3 py-2 text-xs text-[#0F172A]"
                      />
                    </div>
                  )}
                </div>

                <div className="text-xs">
                  <label htmlFor="profile-phone" className="mb-1 block font-semibold text-neutral-700">Số điện thoại nhận vé</label>
                  <InternationalPhoneInput id="profile-phone" value={phone} country={phoneCountry}
                    onChange={value => { setPhone(value); setPhoneChallenge(null); setPhoneOtpInput(''); }}
                    onCountryChange={value => { setPhoneCountry(value); setPhone(''); setPhoneChallenge(null); setPhoneOtpInput(''); }} disabled={savingProfile || phoneBusy} />
                  <p className="mt-1 text-[11px] text-neutral-500">
                    Bạn có thể nhập hoặc sửa số điện thoại. Lưu số mới trước khi xác thực; email cần được xác thực trước khi gửi OTP SĐT.
                  </p>
                </div>

                <div className="rounded-2xl bg-[#F8FAFC] border border-neutral-200/70 p-3.5 text-xs text-neutral-600 space-y-1">
                  <div>Tên đăng nhập: <strong className="text-[#0F172A]">@{profile?.username}</strong></div>
                  <div>Đăng nhập gần nhất: <strong>{formatDateTimeVi(profile?.lastLoginAt)}</strong></div>
                  <div>Quyền: <strong>{profile?.roles.map((r) => r.roleCode).join(', ')}</strong></div>
                </div>

                {profileError && <p role="alert" className="text-xs font-semibold text-rose-700">{profileError}</p>}
                {profileNotice && <p className="text-xs font-semibold text-emerald-700">{profileNotice}</p>}

                <ActionButton type="submit" variant="forest" size="md" disabled={savingProfile}>
                  {savingProfile ? 'Đang lưu hồ sơ…' : 'Lưu thông tin hồ sơ'}
                </ActionButton>
              </>
            )}
          </form>

          {/* OTP Verification Panels for Email & Phone */}
          <div className="lg:col-span-6 space-y-5">
            <p className="text-xs leading-relaxed text-neutral-600">Email là điều kiện bắt buộc để đặt sân. Hãy xác thực email trước; sau đó bạn có thể xác thực thêm số điện thoại nếu muốn.</p>
            {otpFeedback && (
              <div
                role={otpFeedback.type === 'err' ? 'alert' : 'status'}
                className={`rounded-2xl border px-4 py-3 text-xs font-medium ${
                  otpFeedback.type === 'err'
                    ? 'border-rose-200 bg-rose-50 text-rose-800'
                    : 'border-emerald-200 bg-emerald-50 text-emerald-800'
                }`}
              >
                {otpFeedback.text}
              </div>
            )}

            {/* Email Verification Card */}
            <div className="rounded-[28px] border border-neutral-200/90 bg-white p-6 shadow-xs space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="inline-flex items-center gap-2 text-sm font-bold text-[#0F172A]">
                  <Mail className="h-4 w-4 text-[#16422C]" />
                  Xác thực địa chỉ Email
                </div>
                {verifiedEmailIsCurrent ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 text-[11px] font-bold text-emerald-700">
                    <CheckCircle2 className="h-3.5 w-3.5" /> Đã xác thực
                  </span>
                ) : (
                  <span className="rounded-full bg-amber-50 border border-amber-200 px-2.5 py-0.5 text-[11px] font-bold text-amber-800">
                    {emailMatchesSaved ? 'Chưa xác thực' : 'Email mới chưa lưu'}
                  </span>
                )}
              </div>
              <p className="text-xs text-neutral-600">
                Email cần xác thực: <strong>{emailMatchesSaved ? profile?.email || email : email}</strong>
                {verifiedEmailIsCurrent && profile?.emailVerifiedAt && ` • Xác thực lúc ${formatDateTimeVi(profile.emailVerifiedAt)}`}
              </p>

              {!verifiedEmailIsCurrent && (
                <div className="space-y-3 pt-1">
                  <ActionButton
                    variant="outline"
                    size="sm"
                    disabled={emailBusy || !emailMatchesSaved || !email.trim()}
                    onClick={() => void handleRequestOtp('EMAIL')}
                  >
                    {emailBusy ? 'Đang gửi OTP…' : 'Gửi mã OTP xác thực Email'}
                  </ActionButton>
                  {!emailMatchesSaved && <p className="text-xs text-amber-900">Lưu email mới trước khi gửi mã xác thực.</p>}

                  {emailChallenge && (
                    <div className="rounded-2xl border border-[#0E4F7E]/20 bg-[#F8FAFC] p-3.5 space-y-2.5 text-xs">
                      <div className="text-neutral-700">
                        Nhập mã 6 số gửi tới <strong>{emailChallenge.maskedTarget}</strong> (hạn 5 phút)
                      </div>
                      {emailChallenge.sandboxHintOtp && (
                        <div className="rounded-lg bg-amber-50 border border-amber-200 px-2.5 py-1.5 font-mono font-bold text-amber-900">
                          OTP Sandbox: {emailChallenge.sandboxHintOtp}
                        </div>
                      )}
                      <div className="flex gap-2">
                        <input
                          type="text"
                          maxLength={6}
                          placeholder="Nhập 6 số OTP"
                          value={emailOtpInput}
                          onChange={(e) => setEmailOtpInput(e.target.value.replace(/\D/g, ''))}
                          className="flex-1 rounded-xl border border-neutral-200 bg-white px-3 py-2 font-mono text-sm tracking-widest"
                        />
                        <ActionButton
                          variant="forest"
                          size="sm"
                          disabled={emailBusy}
                          onClick={() => void handleVerifyOtp('EMAIL')}
                        >
                          Xác nhận
                        </ActionButton>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Phone Verification Card */}
            <div className="rounded-[28px] border border-neutral-200/90 bg-white p-6 shadow-xs space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="inline-flex items-center gap-2 text-sm font-bold text-[#0F172A]">
                  <Phone className="h-4 w-4 text-[#0E4F7E]" />
                  Xác thực Số điện thoại (không bắt buộc)
                </div>
                {verifiedPhoneIsCurrent ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 text-[11px] font-bold text-emerald-700">
                    <CheckCircle2 className="h-3.5 w-3.5" /> Đã xác thực
                  </span>
                ) : (
                  <span className="rounded-full bg-amber-50 border border-amber-200 px-2.5 py-0.5 text-[11px] font-bold text-amber-800">
                    Chưa xác thực
                  </span>
                )}
              </div>
              <p className="text-xs text-neutral-600">
                Số điện thoại: <strong>{phone || 'Chưa cập nhật'}</strong>
                {verifiedPhoneIsCurrent && profile?.phoneVerifiedAt && ` • Xác thực lúc ${formatDateTimeVi(profile.phoneVerifiedAt)}`}
              </p>
              <p className="text-xs text-neutral-500">Email vẫn là điều kiện bắt buộc để đặt sân; xác thực SĐT không thay thế xác thực email.</p>

              {!verifiedPhoneIsCurrent && (
                <div className="space-y-3 pt-1">
                  {!verifiedEmailIsCurrent && <p className="text-xs text-amber-900">
                    {emailMatchesSaved ? 'Hãy xác thực email trước khi xác thực SĐT.' : 'Lưu và xác thực email mới trước khi xác thực SĐT.'}
                  </p>}
                  {!phoneMatchesSaved && <p className="text-xs text-amber-900">Lưu số điện thoại mới trước khi gửi mã xác thực.</p>}
                  <ActionButton
                    variant="outline"
                    size="sm"
                    disabled={phoneBusy || !phone.trim() || !normalizedContactPhone(phone, phoneCountry) || !verifiedEmailIsCurrent || !phoneMatchesSaved}
                    onClick={() => void handleRequestOtp('PHONE')}
                  >
                    {phoneBusy ? 'Đang tạo OTP…' : 'Gửi mã OTP xác thực SĐT'}
                  </ActionButton>

                  {phoneChallenge && (
                    <div className="rounded-2xl border border-[#0E4F7E]/20 bg-[#F8FAFC] p-3.5 space-y-2.5 text-xs">
                      <div className="text-neutral-700">
                        Nhập mã 6 số cho <strong>{phoneChallenge.maskedTarget}</strong> (hạn 5 phút)
                      </div>
                      {phoneChallenge.sandboxHintOtp && (
                        <div className="rounded-lg bg-amber-50 border border-amber-200 px-2.5 py-1.5 font-mono font-bold text-amber-900">
                          OTP Sandbox: {phoneChallenge.sandboxHintOtp}
                        </div>
                      )}
                      <div className="flex gap-2">
                        <input
                          type="text"
                          maxLength={6}
                          placeholder="Nhập 6 số OTP"
                          value={phoneOtpInput}
                          onChange={(e) => setPhoneOtpInput(e.target.value.replace(/\D/g, ''))}
                          className="flex-1 rounded-xl border border-neutral-200 bg-white px-3 py-2 font-mono text-sm tracking-widest"
                        />
                        <ActionButton
                          variant="forest"
                          size="sm"
                          disabled={phoneBusy}
                          onClick={() => void handleVerifyOtp('PHONE')}
                        >
                          Xác nhận
                        </ActionButton>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>

          <PersonalIdentityKycCard
            defaultFullName={[firstName, lastName].filter(Boolean).join(' ') || session.fullName || ''}
          />
        </div>
      )}

      {/* TAB 5: CÀI ĐẶT & BẢO MẬT */}
      {activeTab === 'SETTINGS' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <form
            onSubmit={handleSaveSettings}
            className="lg:col-span-6 rounded-[28px] border border-neutral-200/90 bg-white p-6 sm:p-7 shadow-xs space-y-4"
          >
            <h2 className="text-lg font-bold text-[#0F172A]">Tùy chọn Thông báo &amp; Đặt sân</h2>

            <label className="flex items-start gap-3 rounded-2xl border border-neutral-200/80 bg-[#F8FAFC] p-3.5 text-xs cursor-pointer">
              <input
                type="checkbox"
                checked={emailTicketEnabled}
                onChange={(e) => setEmailTicketEnabled(e.target.checked)}
                className="mt-0.5 accent-[#16422C]"
              />
              <span>
                <strong className="block text-sm text-[#0F172A]">Gửi vé QR / PIN check-in về Email</strong>
                Tự động gửi phiếu nhận sân ngay khi giao dịch thanh toán được cổng xác nhận.
              </span>
            </label>

            <label className="flex items-start gap-3 rounded-2xl border border-neutral-200/80 bg-[#F8FAFC] p-3.5 text-xs cursor-pointer">
              <input
                type="checkbox"
                checked={emailReceiptEnabled}
                onChange={(e) => setEmailReceiptEnabled(e.target.checked)}
                className="mt-0.5 accent-[#16422C]"
              />
              <span>
                <strong className="block text-sm text-[#0F172A]">Nhận biên lai &amp; thông báo hoàn tiền qua Email</strong>
                Nhận xác nhận thu cọc, biến động thanh toán và thông báo hoàn cọc khi hủy đơn.
              </span>
            </label>

            <label className="flex items-start gap-3 rounded-2xl border border-neutral-200/80 bg-[#F8FAFC] p-3.5 text-xs cursor-pointer">
              <input
                type="checkbox"
                checked={inAppNotificationsEnabled}
                onChange={(e) => setInAppNotificationsEnabled(e.target.checked)}
                className="mt-0.5 accent-[#16422C]"
              />
              <span>
                <strong className="block text-sm text-[#0F172A]">Thông báo sự kiện đặt sân trong Trung tâm Tài khoản</strong>
                Ghi nhận thông báo giữ chỗ, thanh toán và hủy đơn vào mục Thông báo riêng (thông báo bảo mật luôn được bật).
              </span>
            </label>

            <div className="text-xs">
              <label className="mb-1 block font-semibold text-neutral-700">Ghi chú mặc định khi đặt sân</label>
              <input
                type="text"
                maxLength={255}
                placeholder="Ví dụ: Chuẩn bị thêm 2 vợt dự phòng..."
                value={defaultCheckinNote}
                onChange={(e) => setDefaultCheckinNote(e.target.value)}
                className="w-full rounded-xl border border-neutral-200 bg-[#F8F9FA] px-3.5 py-2.5 text-sm text-[#0F172A]"
              />
            </div>

            {settingsNotice && <p className="text-xs font-semibold text-[#16422C]">{settingsNotice}</p>}

            <ActionButton type="submit" variant="forest" size="md" disabled={savingSettings}>
              {savingSettings ? 'Đang lưu…' : 'Lưu cài đặt'}
            </ActionButton>
          </form>

          <form
            onSubmit={handleChangePassword}
            className="lg:col-span-6 rounded-[28px] border border-neutral-200/90 bg-white p-6 sm:p-7 shadow-xs space-y-4"
          >
            <div className="flex items-center gap-2">
              <KeyRound className="h-5 w-5 text-[#16422C]" />
              <h2 className="text-lg font-bold text-[#0F172A]">Đổi mật khẩu &amp; An toàn phiên</h2>
            </div>

            <div className="text-xs">
              <label className="mb-1 block font-semibold text-neutral-700">Mật khẩu hiện tại *</label>
              <input
                type="password"
                required
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                className="w-full rounded-xl border border-neutral-200 bg-[#F8F9FA] px-3.5 py-2.5 text-sm text-[#0F172A]"
              />
            </div>

            <div className="text-xs">
              <label className="mb-1 block font-semibold text-neutral-700">Mật khẩu mới (tối thiểu 8 ký tự) *</label>
              <input
                type="password"
                required
                minLength={8}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                className="w-full rounded-xl border border-neutral-200 bg-[#F8F9FA] px-3.5 py-2.5 text-sm text-[#0F172A]"
              />
            </div>

            <div className="text-xs">
              <label className="mb-1 block font-semibold text-neutral-700">Xác nhận mật khẩu mới *</label>
              <input
                type="password"
                required
                minLength={8}
                value={confirmNewPassword}
                onChange={(e) => setConfirmNewPassword(e.target.value)}
                className="w-full rounded-xl border border-neutral-200 bg-[#F8F9FA] px-3.5 py-2.5 text-sm text-[#0F172A]"
              />
            </div>

            <label className="flex items-center gap-2.5 text-xs text-neutral-700 cursor-pointer">
              <input
                type="checkbox"
                checked={revokeOtherSessions}
                onChange={(e) => setRevokeOtherSessions(e.target.checked)}
                className="accent-[#16422C]"
              />
              <span>Thu hồi phiên đăng nhập trên tất cả thiết bị khác sau khi đổi mật khẩu</span>
            </label>

            {passwordFeedback && (
              <p
                role={passwordFeedback.type === 'err' ? 'alert' : 'status'}
                className={`text-xs font-semibold ${
                  passwordFeedback.type === 'err' ? 'text-rose-700' : 'text-emerald-700'
                }`}
              >
                {passwordFeedback.text}
              </p>
            )}

            <ActionButton type="submit" variant="forest" size="md" disabled={passwordBusy}>
              <Lock className="h-4 w-4" />
              {passwordBusy ? 'Đang cập nhật…' : 'Cập nhật mật khẩu'}
            </ActionButton>
          </form>
        </div>
      )}
    </section>
  );
};
