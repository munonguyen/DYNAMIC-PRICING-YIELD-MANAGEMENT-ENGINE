import type { CountryCode } from 'libphonenumber-js/max';
import { InternationalPhoneInput } from '@shared/components/ui/InternationalPhoneInput';
import { contactNameError, contactPhoneCountry, normalizedContactPhone } from '@shared/utils/contactDetails';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ArrowLeft,
  Bell,
  CalendarClock,
  CheckCheck,
  KeyRound,
  Lock,
  MapPin,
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
  AuthSession,
  CancelBookingResult,
  MyTicketRecord,
} from '@shared/types/marketplace';
import { formatSlotWindow, formatVnd, marketplaceApi } from '@shared/api/marketplaceApi';
import { PaymentMethodLogo } from '@shared/components/ui/PaymentMethodLogo';
import { ActionButton } from '@shared/components/ui/FairwayControls';
import { ContactVerificationCards } from '../components/ContactVerificationCards';
import { PersonalIdentityKycCard } from '../components/PersonalIdentityKycCard';

interface AccountCenterPageProps {
  session: AuthSession;
  initialTab?: AccountTabId;
  onSelectTab?: (tab: AccountTabId) => void;
  onSessionUpdated: (patch: Partial<AuthSession>) => void;
  onLogout: () => void;
  onBackToCourts: () => void;
}

const TAB_CONFIGS: Array<{ id: AccountTabId; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'PAYMENTS', icon: Receipt },
  { id: 'BOOKINGS', icon: Ticket },
  { id: 'NOTIFICATIONS', icon: Bell },
  { id: 'PROFILE', icon: UserCheck },
  { id: 'SETTINGS', icon: Settings },
];

const STATUS_BADGE_CLASS: Record<string, string> = {
  CONFIRMED: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  COMPLETED: 'bg-sky-50 text-sky-700 border-sky-200',
  HELD: 'bg-amber-50 text-amber-800 border-amber-200',
  CANCELLED: 'bg-rose-50 text-rose-700 border-rose-200',
  EXPIRED: 'bg-neutral-100 text-neutral-600 border-neutral-200',
  NO_SHOW: 'bg-rose-50 text-rose-700 border-rose-200',
};

function formatDateTime(iso: string | null | undefined, locale: string): string {
  if (!iso) return '—';
  return new Date(iso).toLocaleString(locale, {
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
  const { t, i18n } = useTranslation();
  const currentLang = i18n.resolvedLanguage || i18n.language || 'vi';
  const dateLocale = currentLang.toLowerCase().startsWith('en') ? 'en-US' : 'vi-VN';

  const [activeTab, setActiveTab] = useState<AccountTabId>(initialTab);
  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab]);

  const changeTab = (next: AccountTabId) => {
    setActiveTab(next);
    onSelectTab?.(next);
  };

  const [profile, setProfile] = useState<AccountProfile | null>(null);
  const [profileLoading, setProfileLoading] = useState(true);
  const [profileError, setProfileError] = useState<string | null>(null);

  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [phoneCountry, setPhoneCountry] = useState<CountryCode>('VN');
  const [emailChangePassword, setEmailChangePassword] = useState('');
  const [phoneBusy, setPhoneBusy] = useState(false);
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileNotice, setProfileNotice] = useState<string | null>(null);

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

  const [payments, setPayments] = useState<MyTicketRecord[]>([]);
  const [paymentsLoading, setPaymentsLoading] = useState(true);
  const [paymentFilter, setPaymentFilter] = useState<'ALL' | 'CONFIRMED' | 'HELD' | 'CANCELLED'>('ALL');
  const [paymentsPage, setPaymentsPage] = useState(0);

  const [bookings, setBookings] = useState<MyTicketRecord[]>([]);
  const [bookingsLoading, setBookingsLoading] = useState(true);
  const [bookingFilter, setBookingFilter] = useState<'ALL' | 'CONFIRMED' | 'HELD' | 'COMPLETED' | 'CANCELLED'>('ALL');
  const [selectedBookingId, setSelectedBookingId] = useState<string | null>(null);
  const [resendEmailInput, setResendEmailInput] = useState('');
  const [bookingActionBusy, setBookingActionBusy] = useState(false);
  const [bookingActionNotice, setBookingActionNotice] = useState<string | null>(null);
  const [lastCancelReceipt, setLastCancelReceipt] = useState<CancelBookingResult | null>(null);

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

  const loadNotifications = useCallback(
    async (onlyUnread = unreadOnly) => {
      setNotifLoading(true);
      try {
        const feed = await marketplaceApi.getAccountNotifications(onlyUnread, 0, 50);
        setNotifications(feed.items);
        setUnreadCount(feed.unreadCount);
      } finally {
        setNotifLoading(false);
      }
    },
    [unreadOnly, currentLang]
  );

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
  }, [paymentsPage, currentLang]);

  useEffect(() => {
    let active = true;
    const ctrl = new AbortController();
    setProfileLoading(true);
    setProfileError(null);
    marketplaceApi
      .getAccountProfile(ctrl.signal)
      .then((p) => {
        if (!active) return;
        hydrateProfileFields(p);
      })
      .catch((err) => {
        if (active && !ctrl.signal.aborted) {
          setProfileError(err instanceof Error ? err.message : t('account.profile.loadError'));
        }
      })
      .finally(() => {
        if (active) setProfileLoading(false);
      });
    return () => {
      active = false;
      ctrl.abort();
    };
  }, [hydrateProfileFields, session.userId, currentLang, t]);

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
  const phoneMatchesSaved = Boolean(
    profile &&
      normalizedContactPhone(phone, phoneCountry) ===
        normalizedContactPhone(profile.phone ?? '', contactPhoneCountry(profile.phone))
  );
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
      if (phone.trim() && !normalizedPhone) throw Error(t('account.profile.invalidPhone'));
      const updated = await marketplaceApi.updateAccountProfile({
        firstName: firstName.trim(),
        lastName: lastName.trim(),
        email: email.trim(),
        phone: normalizedPhone,
        currentPassword: emailChangedFromSaved || !phoneMatchesSaved ? emailChangePassword : undefined,
      });
      hydrateProfileFields(updated);
      setEmailChangePassword('');
      onSessionUpdated({
        fullName: `${updated.firstName} ${updated.lastName}`.trim(),
        email: updated.email,
      });
      setProfileNotice(t('account.profile.saveSuccess'));
      void loadNotifications();
    } catch (err) {
      setProfileError(err instanceof Error ? err.message : t('account.profile.saveError'));
    } finally {
      setSavingProfile(false);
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
      setSettingsNotice(t('account.settings.saveSuccess'));
    } catch (err) {
      setSettingsNotice(err instanceof Error ? err.message : t('account.settings.saveError'));
    } finally {
      setSavingSettings(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPasswordFeedback(null);
    if (newPassword !== confirmNewPassword) {
      setPasswordFeedback({ type: 'err', text: t('account.settings.passwordMismatch') });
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
        text: err instanceof Error ? err.message : t('account.settings.passwordError'),
      });
    } finally {
      setPasswordBusy(false);
    }
  };

  const handleResendTicketEmail = async (booking: MyTicketRecord) => {
    const targetEmail = (resendEmailInput || booking.contactEmail || profile?.email || '').trim();
    if (!targetEmail) {
      setBookingActionNotice(t('account.profile.resendEmailRequired'));
      return;
    }
    setBookingActionBusy(true);
    setBookingActionNotice(null);
    try {
      const res = await marketplaceApi.resendQrTicketEmail(booking.reservationId, targetEmail);
      setBookingActionNotice(res.detailMessage);
    } catch (err) {
      setBookingActionNotice(err instanceof Error ? err.message : t('account.profile.resendEmailError'));
    } finally {
      setBookingActionBusy(false);
    }
  };

  const handleCancelBooking = async (booking: MyTicketRecord) => {
    setBookingActionBusy(true);
    setBookingActionNotice(null);
    setLastCancelReceipt(null);
    try {
      const res = await marketplaceApi.cancelBookingReservation(
        booking.reservationId,
        'USER_CANCELLED_FROM_ACCOUNT'
      );
      setLastCancelReceipt(res);
      setBookingActionNotice(
        res.refundAmount > 0
          ? t('account.bookings.refundEligible', { amount: formatVnd(res.refundAmount) })
          : t('account.bookings.cancelReleased')
      );
      await loadBookingsAndPayments();
      await loadNotifications();
      window.dispatchEvent(new CustomEvent('arenapulse:tickets-updated'));
    } catch (err) {
      setBookingActionNotice(err instanceof Error ? err.message : t('account.bookings.cancelError'));
    } finally {
      setBookingActionBusy(false);
    }
  };

  return (
    <section className="mx-auto max-w-[1360px] px-4 pb-5 pt-24 sm:px-6 sm:pb-10 sm:pt-28 lg:px-10 space-y-4 sm:space-y-6">
      <div className="rounded-[28px] border border-neutral-200/90 bg-white p-4 sm:p-8 shadow-xs">
        <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex min-w-0 items-start gap-3 sm:gap-4">
            <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-[#16422C] text-lg font-bold text-[#E7F7D4]">
              {session.fullName.split(' ').slice(-1)[0]?.slice(0, 2).toUpperCase() || 'AP'}
            </div>
            <div className="min-w-0 break-words">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-xl sm:text-2xl font-bold text-[#0F172A]">
                  {t('account.headerTitle', {
                    name: profile ? `${profile.firstName} ${profile.lastName}` : session.fullName,
                  })}
                </h1>
                <span className="max-w-full break-all rounded-full bg-[#F1F5F9] px-2.5 py-0.5 text-xs font-semibold text-neutral-600">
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
                  {verifiedEmailIsCurrent ? (
                    <ShieldCheck className="h-3.5 w-3.5" />
                  ) : (
                    <ShieldAlert className="h-3.5 w-3.5" />
                  )}
                  {verifiedEmailIsCurrent ? t('account.emailVerified') : t('account.emailUnverified')}
                </span>
                <span
                  className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 font-semibold ${
                    verifiedPhoneIsCurrent
                      ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                      : 'border-amber-200 bg-amber-50 text-amber-800'
                  }`}
                >
                  {verifiedPhoneIsCurrent ? (
                    <ShieldCheck className="h-3.5 w-3.5" />
                  ) : (
                    <ShieldAlert className="h-3.5 w-3.5" />
                  )}
                  {verifiedPhoneIsCurrent ? t('account.phoneVerified') : t('account.phoneUnverified')}
                </span>
                <span className="inline-flex items-center gap-1.5 rounded-full border border-[#0E4F7E]/20 bg-[#0E4F7E]/5 px-2.5 py-1 font-semibold text-[#0E4F7E]">
                  <Bell className="h-3.5 w-3.5" />
                  {t('account.unreadBadge', { count: unreadCount })}
                </span>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <ActionButton variant="outline" size="sm" onClick={onBackToCourts}>
              <ArrowLeft className="h-4 w-4" />
              {t('account.backToCourts')}
            </ActionButton>
            <button
              type="button"
              onClick={onLogout}
              className="min-h-11 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-100 transition cursor-pointer"
            >
              {t('account.logout')}
            </button>
          </div>
        </div>

        <div className="-mx-1 mt-4 flex gap-2 overflow-x-auto border-t border-neutral-100 px-1 pt-4 pb-1 sm:mx-0 sm:mt-6 sm:flex-wrap sm:overflow-visible sm:px-0 sm:pt-5 sm:pb-0">
          {TAB_CONFIGS.map(({ id, icon: Icon }) => {
            const active = activeTab === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => changeTab(id)}
                aria-pressed={active}
                className={`inline-flex min-h-11 shrink-0 items-center gap-2 whitespace-nowrap rounded-xl sm:rounded-2xl px-3 sm:px-4 py-2.5 text-xs sm:text-sm font-semibold transition cursor-pointer ${
                  active
                    ? 'bg-[#16422C] text-white shadow-sm'
                    : 'bg-[#F8FAFC] text-neutral-700 border border-neutral-200/80 hover:border-[#16422C]/40'
                }`}
              >
                <Icon className="h-4 w-4" />
                <span>{t(`account.tabs.${id}`)}</span>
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

      {activeTab === 'PAYMENTS' && (
        <div className="rounded-[28px] border border-neutral-200/90 bg-white p-4 sm:p-7 shadow-xs space-y-5">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="text-lg font-bold text-[#0F172A]">{t('account.payments.title')}</h2>
              <p className="text-xs text-neutral-500 mt-0.5">{t('account.payments.subtitle')}</p>
            </div>
            <div className="flex flex-wrap gap-1.5 text-xs">
              {(
                [
                  ['ALL', t('account.payments.filterAll')],
                  ['CONFIRMED', t('account.payments.filterConfirmed')],
                  ['HELD', t('account.payments.filterHeld')],
                  ['CANCELLED', t('account.payments.filterCancelled')],
                ] as const
              ).map(([code, label]) => (
                <button
                  key={code}
                  type="button"
                  onClick={() => setPaymentFilter(code)}
                  className={`min-h-11 rounded-xl px-3 py-1.5 font-semibold cursor-pointer transition ${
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
            <p className="text-sm text-neutral-500">{t('account.payments.loading')}</p>
          ) : filteredPayments.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-neutral-200 bg-[#F8FAFC] p-8 text-center text-sm text-neutral-500">
              {t('account.payments.empty')}
            </div>
          ) : (
            <div className="space-y-3">
              {filteredPayments.map((tx) => {
                const badgeClass =
                  STATUS_BADGE_CLASS[tx.status] ?? 'bg-neutral-100 text-neutral-700 border-neutral-200';
                const statusLabel = t(`account.statuses.${tx.status}`, { defaultValue: tx.status });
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
                          <span>
                            {t('account.payments.slotPrefix')} {formatSlotWindow(tx.slotStart, tx.slotEnd)}
                          </span>
                          {tx.providerReference && (
                            <span className="break-all font-mono text-[#0E4F7E]">
                              {t('account.payments.txnPrefix')} {tx.providerReference}
                            </span>
                          )}
                          {tx.paidAt && (
                            <span>
                              {t('account.payments.verifiedAt')} {formatDateTime(tx.paidAt, dateLocale)}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="flex sm:flex-col items-end justify-between gap-2 shrink-0">
                      <div className="text-right">
                        <div className="text-base font-bold tabular-nums text-[#0F172A]">
                          {formatVnd(tx.paidOnlineAmount)}
                        </div>
                        <div className="text-[11px] text-neutral-500">
                          {t('account.payments.totalOrder', {
                            total: formatVnd(tx.lockedPrice),
                            remaining: formatVnd(tx.remainingAtVenue),
                          })}
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className={`rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${badgeClass}`}>
                          {statusLabel}
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedBookingId(tx.reservationId);
                            changeTab('BOOKINGS');
                          }}
                          className="text-xs font-semibold text-[#16422C] underline cursor-pointer"
                        >
                          {t('account.payments.detailsQr')}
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
                {t('account.payments.prevPage')}
              </ActionButton>
              <span className="font-semibold text-neutral-600">
                {t('account.payments.pageNum', { page: paymentsPage + 1 })}
              </span>
              <ActionButton
                variant="outline"
                size="sm"
                disabled={payments.length < 25}
                onClick={() => setPaymentsPage((p) => p + 1)}
              >
                {t('account.payments.nextPage')}
              </ActionButton>
            </div>
          )}
        </div>
      )}

      {activeTab === 'BOOKINGS' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="min-w-0 lg:col-span-7 rounded-[28px] border border-neutral-200/90 bg-white p-4 sm:p-6 shadow-xs space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-lg font-bold text-[#0F172A]">
                {t('account.bookings.listTitle', { count: filteredBookings.length })}
              </h2>
              <div className="flex flex-wrap gap-1.5 text-xs">
                {(
                  [
                    ['ALL', t('account.bookings.filterAll')],
                    ['CONFIRMED', t('account.bookings.filterConfirmed')],
                    ['HELD', t('account.bookings.filterHeld')],
                    ['COMPLETED', t('account.bookings.filterCompleted')],
                    ['CANCELLED', t('account.bookings.filterCancelled')],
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
              <p className="text-sm text-neutral-500">{t('account.bookings.loading')}</p>
            ) : filteredBookings.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-neutral-200 bg-[#F8FAFC] p-8 text-center text-sm text-neutral-500">
                {t('account.bookings.empty')}
              </div>
            ) : (
              <div className="space-y-2.5 max-h-[640px] overflow-y-auto pr-1">
                {filteredBookings.map((item) => {
                  const active = selectedBooking?.reservationId === item.reservationId;
                  const badgeClass =
                    STATUS_BADGE_CLASS[item.status] ?? 'bg-neutral-100 text-neutral-700 border-neutral-200';
                  const statusLabel = t(`account.statuses.${item.status}`, { defaultValue: item.status });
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
                          <span className={`inline-block rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${badgeClass}`}>
                            {statusLabel}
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

          <div className="min-w-0 lg:col-span-5 rounded-[28px] border border-neutral-200/90 bg-white p-4 sm:p-6 shadow-xs space-y-4">
            <h3 className="text-base font-bold text-[#0F172A]">{t('account.bookings.detailTitle')}</h3>
            {!selectedBooking ? (
              <p className="text-sm text-neutral-500">{t('account.bookings.selectHint')}</p>
            ) : (
              <div className="space-y-4 text-xs">
                <div className="rounded-2xl bg-[#F8FAFC] border border-neutral-200/70 p-4 space-y-2">
                  <div className="text-sm font-bold text-[#16422C]">
                    {t('account.bookings.courtUnitLabel', {
                      group: selectedBooking.groupName,
                      unit: selectedBooking.unitNumber,
                    })}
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
                      <span className="text-neutral-500 block">{t('account.bookings.slotWindow')}</span>
                      <strong className="text-[#0F172A]">
                        {formatSlotWindow(selectedBooking.slotStart, selectedBooking.slotEnd)}
                      </strong>
                    </div>
                    <div>
                      <span className="text-neutral-500 block">{t('account.bookings.checkinMode')}</span>
                      <strong className="text-[#0F172A]">{selectedBooking.checkinMode}</strong>
                    </div>
                    <div>
                      <span className="text-neutral-500 block">{t('account.bookings.totalPrice')}</span>
                      <strong className="text-[#0F172A] tabular-nums">
                        {formatVnd(selectedBooking.lockedPrice)}
                      </strong>
                    </div>
                    <div>
                      <span className="text-neutral-500 block">{t('account.bookings.paidOnline')}</span>
                      <strong className="text-emerald-700 tabular-nums">
                        {formatVnd(selectedBooking.paidOnlineAmount)}
                      </strong>
                    </div>
                    <div>
                      <span className="text-neutral-500 block">{t('account.bookings.depositPolicy')}</span>
                      <strong className="text-[#0F172A] tabular-nums">
                        {formatVnd(selectedBooking.depositAmount)}
                      </strong>
                    </div>
                    <div>
                      <span className="text-neutral-500 block">{t('account.bookings.remainingVenue')}</span>
                      <strong className="text-[#0E4F7E] tabular-nums">
                        {formatVnd(selectedBooking.remainingAtVenue)}
                      </strong>
                    </div>
                  </div>
                </div>

                {(['COMPLETED', 'NO_SHOW', 'CANCELLED'].includes(selectedBooking.status) ||
                  (selectedBooking.status === 'CONFIRMED' &&
                    Date.parse(selectedBooking.slotEnd ?? '') < Date.now())) && (
                  <button
                    className="rounded-xl border px-4 py-2"
                    onClick={async () => {
                      const reason = window.prompt(t('account.bookings.disputePrompt'));
                      if (!reason?.trim()) return;
                      try {
                        await marketplaceApi.openSettlementDispute(selectedBooking.reservationId, reason);
                        setBookingActionNotice(t('account.bookings.disputeSuccess'));
                      } catch (error) {
                        setBookingActionNotice(
                          error instanceof Error ? error.message : t('account.bookings.disputeError')
                        );
                      }
                    }}
                  >
                    {t('account.bookings.disputeBtn')}
                  </button>
                )}

                {selectedBooking.status === 'CONFIRMED' &&
                (selectedBooking.qrToken || selectedBooking.checkinPinCode) ? (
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
                      <div className="text-sm font-bold text-[#16422C]">
                        {t('account.bookings.validTicketTitle')}
                      </div>
                      {selectedBooking.checkinPinCode && (
                        <div className="font-mono text-sm font-bold text-[#0E4F7E]">
                          {t('account.bookings.pinCounter')} {selectedBooking.checkinPinCode}
                        </div>
                      )}
                      {selectedBooking.qrExpiresAt && (
                        <div className="text-neutral-600">
                          {t('account.bookings.validUntil')}{' '}
                          {formatDateTime(selectedBooking.qrExpiresAt, dateLocale)}
                        </div>
                      )}
                      <div className="text-neutral-500 font-mono truncate">
                        {t('account.bookings.orderId')} {selectedBooking.reservationId}
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="rounded-2xl border border-neutral-200 bg-neutral-50 p-3.5 text-neutral-600">
                    {t('account.bookings.qrRequireConfirmed')}
                  </div>
                )}

                {selectedBooking.status === 'CONFIRMED' && (
                  <div className="flex flex-col sm:flex-row gap-2">
                    <input
                      type="email"
                      value={resendEmailInput}
                      onChange={(e) => setResendEmailInput(e.target.value)}
                      placeholder={t('account.bookings.resendPlaceholder')}
                      className="min-w-0 flex-1 rounded-xl border border-neutral-200 bg-[#F8F9FA] px-3 py-2 text-xs text-[#0F172A]"
                    />
                    <ActionButton
                      variant="forest"
                      size="sm"
                      disabled={bookingActionBusy}
                      onClick={() => void handleResendTicketEmail(selectedBooking)}
                    >
                      <Send className="h-3.5 w-3.5" />
                      {t('account.bookings.resendBtn')}
                    </ActionButton>
                  </div>
                )}

                {(selectedBooking.status === 'HELD' || selectedBooking.status === 'CONFIRMED') && (
                  <div className="pt-2 border-t border-neutral-100 flex flex-wrap items-center justify-between gap-2">
                    <span className="text-neutral-500">{t('account.bookings.cancelPolicyHint')}</span>
                    <button
                      type="button"
                      disabled={bookingActionBusy}
                      onClick={() => void handleCancelBooking(selectedBooking)}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 font-semibold text-rose-700 hover:bg-rose-100 cursor-pointer disabled:opacity-50"
                    >
                      <XCircle className="h-3.5 w-3.5" />
                      {t('account.bookings.cancelBtn')}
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
                    {t('account.bookings.refundApplied')}{' '}
                    <strong>{lastCancelReceipt.appliedRefundPercent}%</strong> •{' '}
                    {t('account.bookings.refundAmountLabel')}{' '}
                    <strong>{formatVnd(lastCancelReceipt.refundAmount)}</strong>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {activeTab === 'NOTIFICATIONS' && (
        <div className="rounded-[28px] border border-neutral-200/90 bg-white p-4 sm:p-7 shadow-xs space-y-5">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="text-lg font-bold text-[#0F172A]">{t('account.notifications.title')}</h2>
              <p className="text-xs text-neutral-500 mt-0.5">{t('account.notifications.subtitle')}</p>
            </div>
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <button
                type="button"
                onClick={() => setUnreadOnly(false)}
                className={`min-h-11 rounded-xl px-3 py-1.5 font-semibold cursor-pointer ${
                  !unreadOnly ? 'bg-[#0F172A] text-white' : 'bg-[#F8FAFC] border border-neutral-200 text-neutral-600'
                }`}
              >
                {t('account.notifications.all')}
              </button>
              <button
                type="button"
                onClick={() => setUnreadOnly(true)}
                className={`min-h-11 rounded-xl px-3 py-1.5 font-semibold cursor-pointer ${
                  unreadOnly ? 'bg-[#0F172A] text-white' : 'bg-[#F8FAFC] border border-neutral-200 text-neutral-600'
                }`}
              >
                {t('account.notifications.unread', { count: unreadCount })}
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
                  {t('account.notifications.markAllRead')}
                </ActionButton>
              )}
            </div>
          </div>

          {notifLoading ? (
            <p className="text-sm text-neutral-500">{t('account.notifications.loading')}</p>
          ) : notifications.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-neutral-200 bg-[#F8FAFC] p-8 text-center text-sm text-neutral-500">
              {unreadOnly ? t('account.notifications.emptyUnread') : t('account.notifications.emptyAll')}
            </div>
          ) : (
            <div className="space-y-2.5">
              {notifications.map((n) => (
                <div
                  key={n.id}
                  className={`flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between rounded-2xl border p-4 transition ${
                    n.read ? 'border-neutral-200/70 bg-[#F8FAFC]' : 'border-[#16422C]/30 bg-[#F4F8F4]'
                  }`}
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      {!n.read && <span className="h-2 w-2 rounded-full bg-emerald-600" />}
                      <span className="rounded-full bg-white border border-neutral-200 px-2 py-0.5 text-[10px] font-bold text-[#0E4F7E]">
                        {t(`account.notifCategories.${n.category}`, { defaultValue: n.category })}
                      </span>
                      <span className="text-[11px] text-neutral-500">
                        {formatDateTime(n.createdAt, dateLocale)}
                      </span>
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
                        {t('account.notifications.markRead')}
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
                        {t('account.notifications.openDetail')}
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {activeTab === 'PROFILE' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <form
            onSubmit={handleSaveProfile}
            className="min-w-0 lg:col-span-6 rounded-[28px] border border-neutral-200/90 bg-white p-4 sm:p-7 shadow-xs space-y-4"
          >
            <h2 className="text-lg font-bold text-[#0F172A]">{t('account.profile.title')}</h2>
            {profileLoading ? (
              <p className="text-sm text-neutral-500">{t('account.profile.loading')}</p>
            ) : (
              <>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 text-xs">
                  <div>
                    <label className="mb-1 block font-semibold text-neutral-700">
                      {t('account.profile.firstName')}
                    </label>
                    <input
                      type="text"
                      required
                      maxLength={80}
                      value={firstName}
                      onChange={(e) => setFirstName(e.target.value)}
                      className="w-full rounded-xl border border-neutral-200 bg-[#F8F9FA] px-3.5 py-2.5 text-sm text-[#0F172A]"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block font-semibold text-neutral-700">
                      {t('account.profile.lastName')}
                    </label>
                    <input
                      type="text"
                      required
                      maxLength={80}
                      value={lastName}
                      onChange={(e) => setLastName(e.target.value)}
                      className="w-full rounded-xl border border-neutral-200 bg-[#F8F9FA] px-3.5 py-2.5 text-sm text-[#0F172A]"
                    />
                  </div>
                </div>

                <div className="text-xs">
                  <label className="mb-1 block font-semibold text-neutral-700">
                    {t('account.profile.emailLabel')}
                  </label>
                  <input
                    type="email"
                    autoComplete="email"
                    required
                    value={email}
                    disabled={profileLoading || savingProfile}
                    onChange={(e) => setEmail(e.target.value)}
                    className="w-full rounded-xl border border-neutral-200 bg-[#F8F9FA] px-3.5 py-2.5 text-sm text-[#0F172A]"
                  />
                  <p className="mt-1 text-[11px] text-neutral-500">{t('account.profile.emailHint')}</p>
                  {(emailChangedFromSaved || !phoneMatchesSaved) && (
                    <div className="mt-2 rounded-xl border border-amber-200 bg-amber-50 p-3 space-y-2">
                      <p className="text-amber-900 font-medium">{t('account.profile.emailChangeWarn')}</p>
                      <input
                        type="password"
                        autoComplete="current-password"
                        placeholder={t('account.profile.emailChangePasswordPlaceholder')}
                        value={emailChangePassword}
                        onChange={(e) => setEmailChangePassword(e.target.value)}
                        className="w-full rounded-lg border border-amber-300 bg-white px-3 py-2 text-xs text-[#0F172A]"
                      />
                    </div>
                  )}
                </div>

                <div className="text-xs">
                  <label htmlFor="profile-phone" className="mb-1 block font-semibold text-neutral-700">
                    {t('account.profile.phoneLabel')}
                  </label>
                  <InternationalPhoneInput
                    id="profile-phone"
                    value={phone}
                    country={phoneCountry}
                    onChange={setPhone}
                    onCountryChange={(value) => {
                      setPhoneCountry(value);
                      setPhone('');
                    }}
                    disabled={savingProfile || phoneBusy}
                  />
                  <p className="mt-1 text-[11px] text-neutral-500">{t('account.profile.phoneHint')}</p>
                </div>

                <div className="rounded-2xl bg-[#F8FAFC] border border-neutral-200/70 p-3.5 text-xs text-neutral-600 space-y-1">
                  <div>
                    {t('account.profile.usernameLabel')}{' '}
                    <strong className="text-[#0F172A]">@{profile?.username}</strong>
                  </div>
                  <div>
                    {t('account.profile.lastLoginLabel')}{' '}
                    <strong>{formatDateTime(profile?.lastLoginAt, dateLocale)}</strong>
                  </div>
                  <div>
                    {t('account.profile.rolesLabel')}{' '}
                    <strong>{profile?.roles.map((r) => r.roleCode).join(', ')}</strong>
                  </div>
                </div>

                {profileError && (
                  <p role="alert" className="text-xs font-semibold text-rose-700">
                    {profileError}
                  </p>
                )}
                {profileNotice && <p className="text-xs font-semibold text-emerald-700">{profileNotice}</p>}

                <ActionButton type="submit" variant="forest" size="md" disabled={savingProfile}>
                  {savingProfile ? t('account.profile.savingBtn') : t('account.profile.saveBtn')}
                </ActionButton>
              </>
            )}
          </form>

          <ContactVerificationCards
            profile={profile}
            email={email}
            phone={phone}
            phoneCountry={phoneCountry}
            dateLocale={dateLocale}
            onPhoneBusyChange={setPhoneBusy}
            onVerified={(updated) => {
              hydrateProfileFields(updated);
              void loadNotifications();
            }}
          />

          <PersonalIdentityKycCard
            defaultFullName={[firstName, lastName].filter(Boolean).join(' ') || session.fullName || ''}
          />
        </div>
      )}

      {activeTab === 'SETTINGS' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <form
            onSubmit={handleSaveSettings}
            className="min-w-0 lg:col-span-6 rounded-[28px] border border-neutral-200/90 bg-white p-4 sm:p-7 shadow-xs space-y-4"
          >
            <h2 className="text-lg font-bold text-[#0F172A]">{t('account.settings.title')}</h2>

            <label className="flex items-start gap-3 rounded-2xl border border-neutral-200/80 bg-[#F8FAFC] p-3.5 text-xs cursor-pointer">
              <input
                type="checkbox"
                checked={emailTicketEnabled}
                onChange={(e) => setEmailTicketEnabled(e.target.checked)}
                className="mt-0.5 accent-[#16422C]"
              />
              <span>
                <strong className="block text-sm text-[#0F172A]">
                  {t('account.settings.emailTicketTitle')}
                </strong>
                {t('account.settings.emailTicketDesc')}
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
                <strong className="block text-sm text-[#0F172A]">
                  {t('account.settings.emailReceiptTitle')}
                </strong>
                {t('account.settings.emailReceiptDesc')}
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
                <strong className="block text-sm text-[#0F172A]">{t('account.settings.inAppTitle')}</strong>
                {t('account.settings.inAppDesc')}
              </span>
            </label>

            <div className="text-xs">
              <label className="mb-1 block font-semibold text-neutral-700">
                {t('account.settings.defaultNoteLabel')}
              </label>
              <input
                type="text"
                maxLength={255}
                placeholder={t('account.settings.defaultNotePlaceholder')}
                value={defaultCheckinNote}
                onChange={(e) => setDefaultCheckinNote(e.target.value)}
                className="w-full rounded-xl border border-neutral-200 bg-[#F8F9FA] px-3.5 py-2.5 text-sm text-[#0F172A]"
              />
            </div>

            {settingsNotice && <p className="text-xs font-semibold text-[#16422C]">{settingsNotice}</p>}

            <ActionButton type="submit" variant="forest" size="md" disabled={savingSettings}>
              {savingSettings ? t('account.settings.savingBtn') : t('account.settings.saveBtn')}
            </ActionButton>
          </form>

          <form
            onSubmit={handleChangePassword}
            className="min-w-0 lg:col-span-6 rounded-[28px] border border-neutral-200/90 bg-white p-4 sm:p-7 shadow-xs space-y-4"
          >
            <div className="flex items-center gap-2">
              <KeyRound className="h-5 w-5 text-[#16422C]" />
              <h2 className="text-lg font-bold text-[#0F172A]">{t('account.settings.passwordTitle')}</h2>
            </div>

            <div className="text-xs">
              <label className="mb-1 block font-semibold text-neutral-700">
                {t('account.settings.currentPassword')}
              </label>
              <input
                type="password"
                autoComplete="current-password"
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                className="w-full rounded-xl border border-neutral-200 bg-[#F8F9FA] px-3.5 py-2.5 text-sm text-[#0F172A]"
              />
              <p className="mt-1 text-[11px] text-neutral-500">{t('account.settings.passwordReauthHint')}</p>
            </div>

            <div className="text-xs">
              <label className="mb-1 block font-semibold text-neutral-700">
                {t('account.settings.newPassword')}
              </label>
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
              <label className="mb-1 block font-semibold text-neutral-700">
                {t('account.settings.confirmPassword')}
              </label>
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
              <span>{t('account.settings.revokeOtherSessions')}</span>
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
              {passwordBusy
                ? t('account.settings.updatingPasswordBtn')
                : t('account.settings.updatePasswordBtn')}
            </ActionButton>
          </form>
        </div>
      )}
    </section>
  );
};
