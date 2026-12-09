import type { CountryCode } from 'libphonenumber-js/max';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import '@shared/i18n/socialProfile';
import { marketplaceApi } from '@shared/api/marketplaceApi';
import type { AccountProfile, AuthSession } from '@shared/types/marketplace';
import type { PersonalUserProfile, ProfileGender } from '@shared/types/socialProfile';
import { InternationalPhoneInput } from '@shared/components/ui/InternationalPhoneInput';
import { ActionButton } from '@shared/components/ui/FairwayControls';
import { contactNameError, contactPhoneCountry, normalizedContactPhone } from '@shared/utils/contactDetails';
import { PersonalIdentityKycCard } from '../components/PersonalIdentityKycCard';
import { ContactVerificationCards } from '../components/ContactVerificationCards';
import { UserSocialProfilePanel } from '../components/UserSocialProfilePanel';

const PROFILE_SPORT_CODES = [
  'FOOTBALL',
  'BADMINTON',
  'TENNIS',
  'PICKLEBALL',
  'BASKETBALL',
  'VOLLEYBALL',
  'SWIMMING',
  'TABLE_TENNIS',
  'RUNNING',
  'OTHER',
] as const;

const PROFILE_GENDERS: ProfileGender[] = ['MALE', 'FEMALE', 'OTHER', 'PREFER_NOT_TO_SAY'];

function safeProfileHttpUrl(raw?: string | null): string | null {
  const v = raw?.trim() ?? '';
  if (!v) return null;
  try {
    const url = new URL(v);
    return ['http:', 'https:'].includes(url.protocol) && url.hostname && !url.username && !url.password
      ? url.href
      : null;
  } catch {
    return null;
  }
}

function isValidProfileIsoDate(raw: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(raw)) return false;
  const [y, m, d] = raw.split('-').map(Number);
  if (y < 1900) return false;
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return false;
  const todayVn = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Ho_Chi_Minh',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
  return raw < todayVn;
}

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

interface UserProfilePageProps {
  userId: string;
  currentUserId: string | null;
  session?: AuthSession | null;
  onSessionUpdated?: (patch: Partial<AuthSession>) => void;
  onChanged?: (value: PersonalUserProfile) => void;
  onOpenCommunity: () => void;
  onBack?: () => void;
  backLabel?: string;
}

export function UserProfilePage({
  userId,
  currentUserId,
  session,
  onSessionUpdated,
  onChanged,
  onOpenCommunity,
  onBack,
  backLabel,
}: UserProfilePageProps) {
  const { t, i18n } = useTranslation();
  const { t: tSocial } = useTranslation('socialProfile');
  const currentLang = i18n.resolvedLanguage || i18n.language || 'vi';
  const dateLocale = currentLang.toLowerCase().startsWith('en') ? 'en-US' : 'vi-VN';
  const isOwner = Boolean(currentUserId && currentUserId === userId);

  const [accountProfile, setAccountProfile] = useState<AccountProfile | null>(null);
  const [accountLoading, setAccountLoading] = useState(false);
  const [personalProfile, setPersonalProfile] = useState<PersonalUserProfile | null>(null);
  const [kycStatus, setKycStatus] = useState<'VERIFIED' | 'PENDING' | 'UNVERIFIED'>('UNVERIFIED');
  const [isEditingProfile, setIsEditingProfile] = useState(false);
  const editorRef = useRef<HTMLDivElement | null>(null);

  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [phoneCountry, setPhoneCountry] = useState<CountryCode>('VN');
  const [bio, setBio] = useState('');
  const [city, setCity] = useState('');
  const [hometown, setHometown] = useState('');
  const [website, setWebsite] = useState('');
  const [favoriteSports, setFavoriteSports] = useState<string[]>([]);
  const [dateOfBirth, setDateOfBirth] = useState('');
  const [gender, setGender] = useState<ProfileGender | null>(null);
  const [emailChangePassword, setEmailChangePassword] = useState('');
  const [phoneBusy, setPhoneBusy] = useState(false);
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileError, setProfileError] = useState<string | null>(null);
  const [profileNotice, setProfileNotice] = useState<string | null>(null);

  const hydrateAccountFields = useCallback((p: AccountProfile) => {
    setAccountProfile(p);
    setFirstName(p.firstName);
    setLastName(p.lastName);
    setEmail(p.email);
    setPhone(p.phone ?? '');
    setPhoneCountry(contactPhoneCountry(p.phone));
  }, []);

  const hydrateSocialFields = useCallback((p: PersonalUserProfile | null) => {
    setPersonalProfile(p);
    if (!p) return;
    setBio(p.bio ?? '');
    setCity(p.city ?? '');
    setHometown(p.hometown ?? '');
    setWebsite(p.website ?? '');
    setFavoriteSports([...(p.favoriteSports ?? [])].slice(0, 8));
    setDateOfBirth(p.dateOfBirth ?? '');
    setGender(p.gender ?? null);
  }, []);

  useEffect(() => {
    if (!isOwner) {
      setAccountProfile(null);
      setIsEditingProfile(false);
      return;
    }
    let active = true;
    const ctrl = new AbortController();
    setAccountLoading(true);
    marketplaceApi
      .getAccountProfile(ctrl.signal)
      .then((p) => {
        if (active) hydrateAccountFields(p);
      })
      .catch(() => {
        // Social profile remains visible even if account summary fetch fails
      })
      .finally(() => {
        if (active) setAccountLoading(false);
      });
    return () => {
      active = false;
      ctrl.abort();
    };
  }, [hydrateAccountFields, isOwner, userId, currentLang]);

  useEffect(() => {
    if (!isOwner) return;
    const ctrl = new AbortController();
    marketplaceApi
      .listMyIdentityKyc(ctrl.signal)
      .then((list) => {
        if (ctrl.signal.aborted) return;
        if (list.some((item) => item.status === 'VERIFIED')) setKycStatus('VERIFIED');
        else if (list.some((item) => item.status === 'PENDING_KYC_VERIFY')) setKycStatus('PENDING');
        else setKycStatus('UNVERIFIED');
      })
      .catch(() => {
        // Optional KYC summary
      });
    return () => ctrl.abort();
  }, [isOwner, userId, isEditingProfile]);

  const emailChangedFromSaved = Boolean(
    accountProfile && email.trim().toLowerCase() !== accountProfile.email.trim().toLowerCase()
  );
  const phoneMatchesSaved = Boolean(
    accountProfile &&
      normalizedContactPhone(phone, phoneCountry) ===
        normalizedContactPhone(accountProfile.phone ?? '', contactPhoneCountry(accountProfile.phone))
  );

  const accountSummary = useMemo(() => {
    if (!isOwner || !accountProfile) return null;
    return {
      fullName: `${accountProfile.firstName} ${accountProfile.lastName}`.trim() || session?.fullName,
      username: accountProfile.username || session?.username || '',
      email: accountProfile.email,
      emailVerified: accountProfile.emailVerified,
      emailVerifiedAt: accountProfile.emailVerifiedAt,
      phone: accountProfile.phone,
      phoneVerified: accountProfile.phoneVerified,
      phoneVerifiedAt: accountProfile.phoneVerifiedAt,
      lastLoginAt: accountProfile.lastLoginAt,
      roles: accountProfile.roles.map((r) => r.roleCode),
      kycStatus,
    };
  }, [accountProfile, isOwner, kycStatus, session?.fullName, session?.username]);

  const toggleFavoriteSport = (code: string) => {
    setFavoriteSports((prev) => {
      if (prev.includes(code)) return prev.filter((item) => item !== code);
      if (prev.length >= 8) return prev;
      return [...prev, code];
    });
  };

  const handleToggleProfileEditor = useCallback(() => {
    setIsEditingProfile((prev) => {
      const next = !prev;
      if (next) {
        if (accountProfile) {
          setFirstName(accountProfile.firstName);
          setLastName(accountProfile.lastName);
          setEmail(accountProfile.email);
          setPhone(accountProfile.phone ?? '');
          setPhoneCountry(contactPhoneCountry(accountProfile.phone));
        }
        if (personalProfile) {
          setBio(personalProfile.bio ?? '');
          setCity(personalProfile.city ?? '');
          setHometown(personalProfile.hometown ?? '');
          setWebsite(personalProfile.website ?? '');
          setFavoriteSports([...(personalProfile.favoriteSports ?? [])].slice(0, 8));
          setDateOfBirth(personalProfile.dateOfBirth ?? '');
          setGender(personalProfile.gender ?? null);
        }
        setEmailChangePassword('');
        setProfileError(null);
        setProfileNotice(null);
        window.setTimeout(() => {
          editorRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }, 60);
      }
      return next;
    });
  }, [accountProfile, personalProfile]);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setProfileNotice(null);
    setProfileError(null);
    setSavingProfile(true);
    try {
      const trimmedFirst = firstName.trim();
      const trimmedLast = lastName.trim();
      const websiteRaw = website.trim();
      const dobRaw = dateOfBirth.trim();
      const nameError = contactNameError(`${trimmedFirst} ${trimmedLast}`);
      const normalizedPhone = phone.trim() ? normalizedContactPhone(phone, phoneCountry) : null;
      if (!trimmedFirst || !trimmedLast) throw Error(tSocial('errors.requiredName'));
      if (nameError) throw Error(nameError);
      if (phone.trim() && !normalizedPhone) throw Error(t('account.profile.invalidPhone'));
      if (websiteRaw && !safeProfileHttpUrl(websiteRaw)) throw Error(tSocial('errors.invalidWebsite'));
      if (dobRaw && !isValidProfileIsoDate(dobRaw)) throw Error(tSocial('errors.invalidDate'));

      if (accountProfile) {
        const updatedAccount = await marketplaceApi.updateAccountProfile({
          firstName: trimmedFirst,
          lastName: trimmedLast,
          email: email.trim(),
          phone: normalizedPhone,
          currentPassword: emailChangedFromSaved || !phoneMatchesSaved ? emailChangePassword : undefined,
        });
        hydrateAccountFields(updatedAccount);
        setEmailChangePassword('');
        onSessionUpdated?.({
          fullName: `${updatedAccount.firstName} ${updatedAccount.lastName}`.trim(),
          email: updatedAccount.email,
        });
      }

      const updatedSocial = await marketplaceApi.updateSocialProfile({
        firstName: trimmedFirst,
        lastName: trimmedLast,
        bio: bio.trim() || null,
        city: city.trim() || null,
        hometown: hometown.trim() || null,
        website: websiteRaw || null,
        favoriteSports: favoriteSports.slice(0, 8),
        dateOfBirth: dobRaw || null,
        gender,
      });
      hydrateSocialFields(updatedSocial);
      onChanged?.(updatedSocial);
      setProfileNotice(t('account.profile.saveSuccess'));
    } catch (err) {
      setProfileError(err instanceof Error ? err.message : t('account.profile.saveError'));
    } finally {
      setSavingProfile(false);
    }
  };

  return (
    <div className="mx-auto w-full max-w-[1240px] space-y-5 px-3 pt-24 pb-24 sm:px-6 sm:pt-28">
      <button
        type="button"
        onClick={onBack ?? onOpenCommunity}
        className="inline-flex items-center gap-2 rounded-full border border-neutral-200 bg-white px-4 py-2 text-sm font-semibold text-[#16422C] hover:bg-[#F4F8F4] cursor-pointer"
      >
        <ArrowLeft className="h-4 w-4" /> {backLabel || tSocial('back')}
      </button>

      <UserSocialProfilePanel
        key={userId}
        userId={userId}
        currentUserId={currentUserId}
        accountSummary={isOwner ? accountSummary : undefined}
        isEditing={isOwner ? isEditingProfile : false}
        onToggleEdit={isOwner ? handleToggleProfileEditor : undefined}
        syncedPersonal={isOwner ? personalProfile : undefined}
        onPersonalLoaded={isOwner ? hydrateSocialFields : undefined}
        onChanged={onChanged}
        onOpenCommunity={onOpenCommunity}
      />

      {isOwner && isEditingProfile && (
        <div
          id="profile-inline-editor"
          ref={editorRef}
          className="grid grid-cols-1 gap-6 lg:grid-cols-12 scroll-mt-24"
        >
          <form
            onSubmit={handleSaveProfile}
            className="lg:col-span-6 rounded-[28px] border border-neutral-200/90 bg-white p-6 sm:p-7 shadow-xs space-y-4"
          >
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-lg font-bold text-[#0F172A]">{t('account.profile.title')}</h2>
              <button
                type="button"
                onClick={() => setIsEditingProfile(false)}
                className="inline-flex items-center gap-1 rounded-full border border-neutral-200 bg-[#F8FAFC] px-3 py-1.5 text-xs font-semibold text-neutral-600 hover:bg-neutral-100 transition cursor-pointer"
              >
                <X className="h-3.5 w-3.5" />
                {tSocial('actions.close')}
              </button>
            </div>

            {accountLoading && !accountProfile ? (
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

                {accountProfile && (
                  <>
                    <div className="text-xs">
                      <label className="mb-1 block font-semibold text-neutral-700">
                        {t('account.profile.emailLabel')}
                      </label>
                      <input
                        type="email"
                        autoComplete="email"
                        required
                        value={email}
                        disabled={accountLoading || savingProfile}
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
                      <label htmlFor="standalone-profile-phone" className="mb-1 block font-semibold text-neutral-700">
                        {t('account.profile.phoneLabel')}
                      </label>
                      <InternationalPhoneInput
                        id="standalone-profile-phone"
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
                  </>
                )}

                <div className="border-t border-neutral-100 pt-4 space-y-3.5 text-xs">
                  <div className="text-sm font-bold text-[#0F172A]">{tSocial('editor.sectionTitle')}</div>

                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div>
                      <label className="mb-1 block font-semibold text-neutral-700">
                        {tSocial('editor.dateOfBirth')}
                      </label>
                      <input
                        type="date"
                        value={dateOfBirth}
                        onChange={(e) => setDateOfBirth(e.target.value)}
                        className="w-full rounded-xl border border-neutral-200 bg-[#F8F9FA] px-3.5 py-2.5 text-sm text-[#0F172A]"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block font-semibold text-neutral-700">
                        {tSocial('editor.gender')}
                      </label>
                      <select
                        value={gender ?? ''}
                        onChange={(e) => setGender((e.target.value || null) as ProfileGender | null)}
                        className="w-full rounded-xl border border-neutral-200 bg-[#F8F9FA] px-3.5 py-2.5 text-sm text-[#0F172A]"
                      >
                        <option value="">{tSocial('genders.NONE')}</option>
                        {PROFILE_GENDERS.map((g) => (
                          <option key={g} value={g}>
                            {tSocial(`genders.${g}`)}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div>
                    <label className="mb-1 flex items-center justify-between font-semibold text-neutral-700">
                      <span>{tSocial('editor.bio')}</span>
                      <span className="tabular-nums text-neutral-400">{bio.length}/300</span>
                    </label>
                    <textarea
                      rows={3}
                      maxLength={300}
                      placeholder={tSocial('editor.bioPlaceholder')}
                      value={bio}
                      onChange={(e) => setBio(e.target.value)}
                      className="w-full rounded-xl border border-neutral-200 bg-[#F8F9FA] px-3.5 py-2.5 text-sm text-[#0F172A]"
                    />
                  </div>

                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div>
                      <label className="mb-1 block font-semibold text-neutral-700">
                        {tSocial('editor.city')}
                      </label>
                      <input
                        type="text"
                        maxLength={80}
                        placeholder={tSocial('editor.cityPlaceholder')}
                        value={city}
                        onChange={(e) => setCity(e.target.value)}
                        className="w-full rounded-xl border border-neutral-200 bg-[#F8F9FA] px-3.5 py-2.5 text-sm text-[#0F172A]"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block font-semibold text-neutral-700">
                        {tSocial('editor.hometown')}
                      </label>
                      <input
                        type="text"
                        maxLength={80}
                        placeholder={tSocial('editor.hometownPlaceholder')}
                        value={hometown}
                        onChange={(e) => setHometown(e.target.value)}
                        className="w-full rounded-xl border border-neutral-200 bg-[#F8F9FA] px-3.5 py-2.5 text-sm text-[#0F172A]"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="mb-1 block font-semibold text-neutral-700">
                      {tSocial('editor.website')}
                    </label>
                    <input
                      type="url"
                      maxLength={255}
                      placeholder={tSocial('editor.websitePlaceholder')}
                      value={website}
                      onChange={(e) => setWebsite(e.target.value)}
                      className="w-full rounded-xl border border-neutral-200 bg-[#F8F9FA] px-3.5 py-2.5 text-sm text-[#0F172A]"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <span className="block font-semibold text-neutral-700">
                      {tSocial('editor.favoriteSportsHint', { count: favoriteSports.length })}
                    </span>
                    <div className="flex flex-wrap gap-1.5">
                      {PROFILE_SPORT_CODES.map((code) => {
                        const active = favoriteSports.includes(code);
                        const blocked = !active && favoriteSports.length >= 8;
                        return (
                          <button
                            key={code}
                            type="button"
                            disabled={blocked}
                            aria-pressed={active}
                            onClick={() => toggleFavoriteSport(code)}
                            className={`rounded-full px-3 py-1.5 text-xs font-semibold transition cursor-pointer ${
                              active
                                ? 'bg-[#16422C] text-white'
                                : 'border border-neutral-200 bg-[#F8FAFC] text-neutral-700 disabled:opacity-40'
                            }`}
                          >
                            {tSocial(`sports.${code}`)}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>

                {accountProfile && (() => {
                  const joinedAt = accountProfile.createdAt ?? personalProfile?.joinedAt ?? null;
                  const latestProfileUpdatedAt = (() => {
                    const a = accountProfile.profileUpdatedAt ?? null;
                    const b = personalProfile?.profileUpdatedAt ?? null;
                    if (a && b) return new Date(a).getTime() >= new Date(b).getTime() ? a : b;
                    return a ?? b;
                  })();
                  const updatedByLabel =
                    accountProfile.updatedByScope === 'ADMIN'
                      ? t('account.profile.updatedByAdminBadge')
                      : accountProfile.updatedByScope === 'SELF' || personalProfile?.profileUpdatedAt
                        ? t('account.profile.updatedBySelfBadge')
                        : null;
                  return (
                  <div className="rounded-2xl bg-[#F8FAFC] border border-neutral-200/70 p-3.5 text-xs text-neutral-600 space-y-1">
                    <div>
                      {t('account.profile.usernameLabel')}{' '}
                      <strong className="text-[#0F172A]">@{accountProfile.username}</strong>
                    </div>
                    {joinedAt && (
                      <div>
                        {t('account.profile.joinedAtLabel')}{' '}
                        <strong className="tabular-nums">{formatDateTime(joinedAt, dateLocale)}</strong>
                      </div>
                    )}
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span>{t('account.profile.profileUpdatedAtLabel')}</span>
                      <strong className="tabular-nums text-[#0F172A]">
                        {latestProfileUpdatedAt
                          ? formatDateTime(latestProfileUpdatedAt, dateLocale)
                          : t('account.profile.notUpdatedYet')}
                      </strong>
                      {latestProfileUpdatedAt && updatedByLabel && (
                        <span className="rounded-full bg-[#E6F1F8] px-2 py-0.5 text-[10.5px] font-semibold text-[#0E4F7E]">
                          {updatedByLabel}
                        </span>
                      )}
                    </div>
                    <div>
                      {t('account.profile.lastLoginLabel')}{' '}
                      <strong className="tabular-nums">{formatDateTime(accountProfile.lastLoginAt, dateLocale)}</strong>
                    </div>
                    <div>
                      {t('account.profile.rolesLabel')}{' '}
                      <strong>
                        {accountProfile.roles
                          .map((r) => t(`common.roles.${r.roleCode}`, { defaultValue: r.roleCode }))
                          .join(', ')}
                      </strong>
                    </div>
                  </div>
                  );
                })()}

                {profileError && (
                  <p role="alert" className="text-xs font-semibold text-rose-700">
                    {profileError}
                  </p>
                )}
                {profileNotice && <p className="text-xs font-semibold text-emerald-700">{profileNotice}</p>}

                <div className="flex flex-wrap items-center gap-2.5">
                  <ActionButton type="submit" variant="forest" size="md" disabled={savingProfile}>
                    {savingProfile ? t('account.profile.savingBtn') : t('account.profile.saveBtn')}
                  </ActionButton>
                  <ActionButton
                    type="button"
                    variant="outline"
                    size="md"
                    disabled={savingProfile}
                    onClick={() => setIsEditingProfile(false)}
                  >
                    {tSocial('actions.hideEditProfile')}
                  </ActionButton>
                </div>
              </>
            )}
          </form>

          <ContactVerificationCards
            profile={accountProfile}
            email={email}
            phone={phone}
            phoneCountry={phoneCountry}
            dateLocale={dateLocale}
            onPhoneBusyChange={setPhoneBusy}
            onVerified={hydrateAccountFields}
          />

          <PersonalIdentityKycCard
            defaultFullName={[firstName, lastName].filter(Boolean).join(' ') || session?.fullName || ''}
          />
        </div>
      )}
    </div>
  );
}
