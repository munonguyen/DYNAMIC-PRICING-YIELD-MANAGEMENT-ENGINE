import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import {
  AlertCircle,
  AtSign,
  Calendar,
  Camera,
  CheckCircle2,
  Clock3,
  Globe,
  Heart,
  Home,
  LoaderCircle,
  Lock,
  Mail,
  MapPin,
  MessageSquare,
  Pencil,
  Phone,
  PlusCircle,
  RefreshCw,
  ShieldCheck,
  Trash2,
  User,
  UserCheck,
  UserPlus,
  X,
} from 'lucide-react';
import '@shared/i18n/socialProfile';
import type {
  PersonalUserProfile,
  ProfileGender,
  ProfileMediaKind,
  ProfilePost,
  PublicUserProfile,
  UpdateSocialProfile,
} from '@shared/types/socialProfile';

export interface AccountSummaryInfo {
  fullName?: string;
  username: string;
  email: string;
  emailVerified: boolean;
  emailVerifiedAt?: string | null;
  phone: string | null;
  phoneVerified: boolean;
  phoneVerifiedAt?: string | null;
  lastLoginAt: string | null;
  roles: string[];
  kycStatus?: 'VERIFIED' | 'PENDING' | 'UNVERIFIED' | null;
}

export interface Props {
  profile: PublicUserProfile;
  personal: PersonalUserProfile | null;
  posts: ProfilePost[];
  nextCursor: string | null;
  totalPosts: number;
  loadingPosts: boolean;
  postsError: string | null;
  saving: boolean;
  busyMedia: ProfileMediaKind | null;
  error: string | null;
  accountSummary?: AccountSummaryInfo | null;
  isEditing?: boolean;
  onToggleEdit?: () => void;
  canFollow?: boolean;
  isFollowing?: boolean;
  followBusy?: boolean;
  followError?: string | null;
  onToggleFollow?: () => Promise<void> | void;
  onSave: (value: UpdateSocialProfile) => Promise<void>;
  onUploadMedia: (kind: ProfileMediaKind, file: File) => Promise<void>;
  onRemoveMedia: (kind: ProfileMediaKind) => Promise<void>;
  onLoadMore: () => void;
  onRetryPosts: () => void;
  onOpenCommunity: () => void;
}

const SPORT_CODES = [
  'FOOTBALL', 'BADMINTON', 'TENNIS', 'PICKLEBALL', 'BASKETBALL',
  'VOLLEYBALL', 'SWIMMING', 'TABLE_TENNIS', 'RUNNING', 'OTHER',
] as const;
const GENDERS: ProfileGender[] = ['MALE', 'FEMALE', 'OTHER', 'PREFER_NOT_TO_SAY'];
const MAX_MEDIA_BYTES = 8 * 1024 * 1024;
const ALLOWED_MIME = new Set(['image/jpeg', 'image/png']);

function safeHttpUrl(raw?: string | null): string | null {
  const v = raw?.trim() ?? '';
  if (!v) return null;
  try {
    const url = new URL(v);
    return ['http:', 'https:'].includes(url.protocol) && url.hostname && !url.username && !url.password ? url.href : null;
  } catch { return null; }
}

function isValidIsoDate(raw: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(raw)) return false;
  const [y, m, d] = raw.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

function getInitials(name: string, username: string): string {
  const parts = (name || username || 'U').trim().split(/\s+/).filter(Boolean);
  return (parts.length >= 2 ? `${parts[0][0]}${parts[parts.length - 1][0]}` : parts[0].slice(0, 2)).toUpperCase();
}

function formatDate(iso: string | null | undefined, lang: string): string {
  if (!iso) return '';
  const ts = Date.parse(/^\d{4}-\d{2}-\d{2}$/.test(iso) ? `${iso}T00:00:00` : iso);
  if (Number.isNaN(ts)) return iso;
  return new Intl.DateTimeFormat(lang.startsWith('en') ? 'en-US' : 'vi-VN', {
    day: '2-digit', month: '2-digit', year: 'numeric',
  }).format(new Date(ts));
}

function formatDateTime(iso: string | null | undefined, lang: string): string {
  if (!iso) return '—';
  const ts = Date.parse(iso);
  if (Number.isNaN(ts)) return iso;
  return new Intl.DateTimeFormat(lang.startsWith('en') ? 'en-US' : 'vi-VN', {
    hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit', year: 'numeric',
  }).format(new Date(ts));
}

export function UserSocialProfileView(props: Props) {
  const {
    profile, personal, posts, nextCursor, totalPosts, loadingPosts, postsError,
    saving, busyMedia, error, accountSummary, isEditing = false, onToggleEdit,
    canFollow = false, isFollowing = false, followBusy = false, followError = null, onToggleFollow,
    onSave, onUploadMedia, onRemoveMedia, onLoadMore, onRetryPosts, onOpenCommunity,
  } = props;
  const { t, i18n } = useTranslation('socialProfile');
  const { t: tMain } = useTranslation();
  const isOwner = personal !== null && personal.id === profile.id;
  const coverInputRef = useRef<HTMLInputElement>(null);
  const avatarInputRef = useRef<HTMLInputElement>(null);
  const submitLockRef = useRef(false);
  const dialogRef = useRef<HTMLFormElement>(null);
  const savingRef = useRef(false);
  savingRef.current = saving;

  const [coverBroken, setCoverBroken] = useState(false);
  const [avatarBroken, setAvatarBroken] = useState(false);
  const [mediaError, setMediaError] = useState<string | null>(null);
  const [editorOpen, setEditorOpen] = useState(false);
  const [localSaving, setLocalSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [draft, setDraft] = useState<UpdateSocialProfile>({
    firstName: '', lastName: '', bio: null, city: null, hometown: null,
    website: null, favoriteSports: [], dateOfBirth: null, gender: null,
  });

  useEffect(() => setCoverBroken(false), [profile.coverUrl]);
  useEffect(() => setAvatarBroken(false), [profile.avatarUrl]);

  const openEditor = () => {
    if (!personal) return;
    setDraft({
      firstName: personal.firstName ?? '',
      lastName: personal.lastName ?? '',
      bio: personal.bio ?? '',
      city: personal.city ?? '',
      hometown: personal.hometown ?? '',
      website: personal.website ?? '',
      favoriteSports: [...(personal.favoriteSports ?? [])].slice(0, 8),
      dateOfBirth: personal.dateOfBirth ?? '',
      gender: personal.gender ?? null,
    });
    setFormError(null);
    setEditorOpen(true);
  };

  const handleFileChange = async (kind: ProfileMediaKind, event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file || busyMedia) return;
    setMediaError(null);
    if (!ALLOWED_MIME.has(file.type)) { setMediaError(t('errors.invalidFileType')); return; }
    if (file.size > MAX_MEDIA_BYTES) { setMediaError(t('errors.fileTooLarge')); return; }
    try { await onUploadMedia(kind, file); }
    catch (err) { setMediaError(err instanceof Error ? err.message : t('errors.mediaFailed')); }
  };

  const handleRemove = async (kind: ProfileMediaKind) => {
    if (busyMedia) return;
    setMediaError(null);
    try { await onRemoveMedia(kind); }
    catch (err) { setMediaError(err instanceof Error ? err.message : t('errors.mediaFailed')); }
  };

  const toggleSport = (code: string) => {
    setDraft((prev) => {
      const exists = prev.favoriteSports.includes(code);
      if (exists) return { ...prev, favoriteSports: prev.favoriteSports.filter((s) => s !== code) };
      if (prev.favoriteSports.length >= 8) return prev;
      return { ...prev, favoriteSports: [...prev.favoriteSports, code] };
    });
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (submitLockRef.current || saving || localSaving) return;
    const firstName = draft.firstName.trim();
    const lastName = draft.lastName.trim();
    const websiteRaw = (draft.website ?? '').trim();
    const dobRaw = (draft.dateOfBirth ?? '').trim();
    if (!firstName || !lastName) { setFormError(t('errors.requiredName')); return; }
    if (websiteRaw && !safeHttpUrl(websiteRaw)) { setFormError(t('errors.invalidWebsite')); return; }
    if (dobRaw && !isValidIsoDate(dobRaw)) { setFormError(t('errors.invalidDate')); return; }

    submitLockRef.current = true;
    setLocalSaving(true);
    setFormError(null);
    try {
      await onSave({
        firstName,
        lastName,
        bio: (draft.bio ?? '').trim() || null,
        city: (draft.city ?? '').trim() || null,
        hometown: (draft.hometown ?? '').trim() || null,
        website: websiteRaw || null,
        favoriteSports: draft.favoriteSports.slice(0, 8),
        dateOfBirth: dobRaw || null,
        gender: draft.gender ?? null,
      });
      setEditorOpen(false);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : t('errors.saveFailed'));
    } finally {
      submitLockRef.current = false;
      setLocalSaving(false);
    }
  };

  useEffect(() => {
    if (!editorOpen || !isOwner) return;
    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const focusable = () => Array.from(dialogRef.current?.querySelectorAll<HTMLElement>(
      'button:not([disabled]), input:not([disabled]), textarea:not([disabled]), select:not([disabled]), a[href], [tabindex="0"]',
    ) ?? []).filter((element) => element.offsetParent !== null);
    const initialInput = dialogRef.current?.querySelector<HTMLInputElement>('input[type="text"]');
    (initialInput ?? dialogRef.current)?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !savingRef.current && !submitLockRef.current) {
        event.preventDefault();
        event.stopPropagation();
        setEditorOpen(false);
      }
      if (event.key !== 'Tab') return;
      const elements = focusable();
      const first = elements[0];
      const last = elements[elements.length - 1];
      if (!first || !last) { event.preventDefault(); dialogRef.current?.focus(); return; }
      if (event.shiftKey && (document.activeElement === first || !dialogRef.current?.contains(document.activeElement))) {
        event.preventDefault(); last.focus();
      } else if (!event.shiftKey && (document.activeElement === last || !dialogRef.current?.contains(document.activeElement))) {
        event.preventDefault(); first.focus();
      }
    };
    document.addEventListener('keydown', onKeyDown, true);
    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener('keydown', onKeyDown, true);
      if (previousFocus?.isConnected) previousFocus.focus();
    };
  }, [editorOpen, isOwner]);

  const safeWebsite = safeHttpUrl(profile.website);
  const showCover = Boolean(profile.coverUrl && !coverBroken);
  const showAvatar = Boolean(profile.avatarUrl && !avatarBroken);
  const hasPublicIntro = Boolean(profile.city || profile.hometown || safeWebsite || profile.favoriteSports.length > 0);
  const isBusySave = saving || localSaving;
  const embeddedInAccount = accountSummary !== undefined || Boolean(onToggleEdit);

  return (
    <div className={`w-full space-y-5 overflow-x-hidden ${embeddedInAccount ? '' : 'mx-auto max-w-[1120px]'}`}>
      <section className="overflow-hidden rounded-[26px] border border-neutral-200/90 bg-white shadow-xs">
        <div className="relative h-44 w-full bg-gradient-to-br from-[#0F2E1F] via-[#16422C] to-[#235D3E] sm:h-56">
          {showCover && (
            <img src={profile.coverUrl!} alt={profile.fullName} onError={() => setCoverBroken(true)} className="h-full w-full object-cover" />
          )}
          {isOwner && (
            <div className="absolute right-3 bottom-3 flex flex-wrap gap-2">
              <input ref={coverInputRef} type="file" accept="image/jpeg,image/png" className="hidden" onChange={(e) => void handleFileChange('COVER', e)} />
              <button type="button" disabled={busyMedia !== null} onClick={() => coverInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 rounded-full bg-white/95 px-3 py-1.5 text-xs font-semibold text-[#16422C] shadow-xs hover:bg-white disabled:opacity-60">
                <Camera className="h-3.5 w-3.5" />
                {busyMedia === 'COVER' ? t('actions.uploading') : t('actions.changeCover')}
              </button>
              {profile.coverUrl && (
                <button type="button" disabled={busyMedia !== null} onClick={() => void handleRemove('COVER')} aria-label={t('actions.removeCover')}
                  className="inline-flex items-center gap-1 rounded-full bg-[#0F172A]/80 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-[#0F172A] disabled:opacity-60">
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          )}
        </div>

        <div className="px-4 pb-5 sm:px-6">
          <div className="-mt-12 flex flex-col gap-4 sm:-mt-14 sm:flex-row sm:items-end sm:justify-between">
            <div className="flex min-w-0 items-start gap-4">
              <div className="relative shrink-0">
                <div className="flex h-24 w-24 items-center justify-center overflow-hidden rounded-full border-4 border-white bg-[#16422C] text-2xl font-bold text-[#E7F7D4] shadow-sm sm:h-28 sm:w-28">
                  {showAvatar ? (
                    <img src={profile.avatarUrl!} alt={profile.fullName} onError={() => setAvatarBroken(true)} className="h-full w-full object-cover" />
                  ) : getInitials(profile.fullName, profile.username)}
                </div>
                {isOwner && (
                  <div className="mt-1 flex justify-center gap-1.5">
                    <input ref={avatarInputRef} type="file" accept="image/jpeg,image/png" className="hidden" onChange={(e) => void handleFileChange('AVATAR', e)} />
                    <button type="button" disabled={busyMedia !== null} onClick={() => avatarInputRef.current?.click()} aria-label={t('actions.changeAvatar')}
                      className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-neutral-200 bg-white text-[#16422C] shadow-xs hover:bg-[#F4F8F4] disabled:opacity-60">
                      <Camera className="h-3.5 w-3.5" />
                    </button>
                    {profile.avatarUrl && (
                      <button type="button" disabled={busyMedia !== null} onClick={() => void handleRemove('AVATAR')} aria-label={t('actions.removeAvatar')}
                        className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-neutral-200 bg-white text-rose-700 shadow-xs hover:bg-rose-50 disabled:opacity-60">
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                )}
              </div>

              <div className="min-w-0 pt-14 pb-1 sm:pt-16">
                <h1 className="break-words text-xl font-bold text-[#0F172A] sm:text-2xl">{profile.fullName || profile.username}</h1>
                <p className="break-all text-xs font-medium text-neutral-500">@{profile.username}</p>
                <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-neutral-600">
                  {profile.joinedAt && <span>{t('memberSince', { date: formatDate(profile.joinedAt, i18n.language) })}</span>}
                  <span className="font-semibold text-[#16422C] tabular-nums">{t('postsCount', { count: profile.publishedPostCount })}</span>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              {canFollow && !isOwner && onToggleFollow && (
                <button
                  type="button"
                  disabled={followBusy}
                  aria-pressed={isFollowing}
                  onClick={() => void onToggleFollow()}
                  className={`inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-semibold transition cursor-pointer disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#16422C] ${
                    isFollowing
                      ? 'border border-[#16422C]/35 bg-[#E7F7D4] text-[#0B2217] hover:bg-[#D7F0BC]'
                      : 'bg-[#16422C] text-white hover:bg-[#0F2E1F]'
                  }`}
                >
                  {followBusy ? (
                    <LoaderCircle className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                  ) : isFollowing ? (
                    <UserCheck className="h-3.5 w-3.5" aria-hidden="true" />
                  ) : (
                    <UserPlus className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                  <span>
                    {followBusy
                      ? tMain('communityMessenger.profile.followSaving')
                      : isFollowing
                        ? tMain('communityMessenger.profile.followingBtn')
                        : tMain('communityMessenger.profile.followBtn')}
                  </span>
                </button>
              )}
              {isOwner && (
                <button
                  type="button"
                  aria-expanded={onToggleEdit ? isEditing : editorOpen}
                  onClick={() => {
                    if (onToggleEdit) onToggleEdit();
                    else openEditor();
                  }}
                  className={`inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-semibold transition cursor-pointer ${
                    onToggleEdit && isEditing
                      ? 'border border-[#16422C] bg-[#F4F8F4] text-[#16422C] hover:bg-[#E7F7D4]'
                      : 'bg-[#16422C] text-white hover:bg-[#0F2E1F]'
                  }`}
                >
                  {onToggleEdit && isEditing ? (
                    <>
                      <X className="h-3.5 w-3.5" /> {t('actions.hideEditProfile')}
                    </>
                  ) : (
                    <>
                      <Pencil className="h-3.5 w-3.5" /> {t('actions.editProfile')}
                    </>
                  )}
                </button>
              )}
              <button type="button" onClick={onOpenCommunity}
                className="inline-flex items-center gap-1.5 rounded-full border border-[#16422C]/25 bg-[#F4F8F4] px-4 py-2 text-xs font-semibold text-[#16422C] hover:bg-[#E7F7D4] cursor-pointer">
                <PlusCircle className="h-3.5 w-3.5" /> {t('actions.openCommunity')}
              </button>
            </div>
          </div>

          <p className="mt-4 whitespace-pre-wrap break-words text-sm leading-relaxed text-neutral-700">
            {profile.bio?.trim() ? profile.bio : <span className="text-neutral-400">{t('intro.bioEmpty')}</span>}
          </p>
          {(error || mediaError || followError) && (
            <p role="alert" className="mt-3 inline-flex items-center gap-1.5 rounded-xl bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700">
              <AlertCircle className="h-4 w-4 shrink-0" /> {mediaError || followError || error}
            </p>
          )}
        </div>
      </section>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <aside className="space-y-4 lg:col-span-4">
          <div className="rounded-[24px] border border-neutral-200/90 bg-white p-5 shadow-xs space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-[#0F172A]">{t('intro.title')}</h2>
              <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200/80 bg-[#F4F8F4] px-2.5 py-0.5 text-[10.5px] font-semibold text-[#16422C]">
                <Globe className="h-3 w-3" /> {t('publicBadge')}
              </span>
            </div>

            {!hasPublicIntro ? (
              <div className="rounded-2xl border border-dashed border-neutral-200 bg-[#F8FAFC] p-4 space-y-2.5">
                <p className="text-xs leading-relaxed text-neutral-500">
                  {isOwner ? t('intro.emptyOwner') : t('intro.emptyVisitor')}
                </p>
                {isOwner && !isEditing && (
                  <button
                    type="button"
                    onClick={() => {
                      if (onToggleEdit) onToggleEdit();
                      else openEditor();
                    }}
                    className="inline-flex items-center gap-1.5 rounded-full border border-[#16422C]/25 bg-white px-3 py-1.5 text-xs font-semibold text-[#16422C] hover:bg-[#E7F7D4]/60 transition cursor-pointer"
                  >
                    <Pencil className="h-3 w-3" />
                    {t('actions.addIntro')}
                  </button>
                )}
              </div>
            ) : (
              <div className="space-y-3 text-xs">
                {profile.city && (
                  <div className="flex items-start gap-3">
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#F4F8F4] text-[#16422C]">
                      <MapPin className="h-4 w-4" />
                    </span>
                    <div className="min-w-0 pt-0.5">
                      <div className="text-[11px] font-medium text-neutral-500">{t('intro.city')}</div>
                      <div className="break-words font-semibold text-[#0F172A]">{profile.city}</div>
                    </div>
                  </div>
                )}

                {profile.hometown && (
                  <div className="flex items-start gap-3">
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#F4F8F4] text-[#16422C]">
                      <Home className="h-4 w-4" />
                    </span>
                    <div className="min-w-0 pt-0.5">
                      <div className="text-[11px] font-medium text-neutral-500">{t('intro.hometown')}</div>
                      <div className="break-words font-semibold text-[#0F172A]">{profile.hometown}</div>
                    </div>
                  </div>
                )}

                {safeWebsite && (
                  <div className="flex items-start gap-3">
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#F4F8F4] text-[#16422C]">
                      <Globe className="h-4 w-4" />
                    </span>
                    <div className="min-w-0 pt-0.5">
                      <div className="text-[11px] font-medium text-neutral-500">{t('intro.website')}</div>
                      <a
                        href={safeWebsite}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="break-all font-semibold text-[#16422C] underline underline-offset-2"
                      >
                        {safeWebsite}
                      </a>
                    </div>
                  </div>
                )}

                {profile.favoriteSports.length > 0 && (
                  <div className="border-t border-neutral-100 pt-3 space-y-2">
                    <span className="block text-[11px] font-semibold uppercase tracking-wider text-neutral-500">
                      {t('intro.favoriteSports')}
                    </span>
                    <div className="flex flex-wrap gap-1.5">
                      {profile.favoriteSports.map((code) => (
                        <span
                          key={code}
                          className="rounded-full border border-[#16422C]/15 bg-[#F4F8F4] px-2.5 py-1 text-[11px] font-semibold text-[#16422C]"
                        >
                          {t(`sports.${code}`, { defaultValue: code })}
                        </span>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          {isOwner && (personal || accountSummary) && (
            <div className="rounded-[24px] border border-neutral-200/90 bg-white p-5 shadow-xs space-y-4 text-xs">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-bold text-[#0F172A]">{t('intro.privateSectionTitle')}</h2>
                <span className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-[10.5px] font-semibold text-amber-900">
                  <Lock className="h-3 w-3" /> {t('privateBadge')}
                </span>
              </div>

              <div className="space-y-2">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-neutral-400">
                  {t('intro.identityGroup')}
                </div>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <div className="rounded-2xl border border-neutral-200/70 bg-[#F8FAFC] p-3">
                    <div className="flex items-center gap-1.5 text-[11px] text-neutral-500">
                      <User className="h-3.5 w-3.5 shrink-0" />
                      <span>{t('intro.fullName')}</span>
                    </div>
                    <div className="mt-1 break-words font-semibold text-[#0F172A]">
                      {accountSummary?.fullName || profile.fullName || profile.username}
                    </div>
                  </div>
                  <div className="rounded-2xl border border-neutral-200/70 bg-[#F8FAFC] p-3">
                    <div className="flex items-center gap-1.5 text-[11px] text-neutral-500">
                      <AtSign className="h-3.5 w-3.5 shrink-0" />
                      <span>{t('intro.username')}</span>
                    </div>
                    <div className="mt-1 break-all font-semibold text-[#0F172A]">
                      @{accountSummary?.username || profile.username}
                    </div>
                  </div>
                  <div className="rounded-2xl border border-neutral-200/70 bg-[#F8FAFC] p-3">
                    <div className="flex items-center gap-1.5 text-[11px] text-neutral-500">
                      <Calendar className="h-3.5 w-3.5 shrink-0" />
                      <span>{t('intro.dateOfBirth')}</span>
                    </div>
                    <div className="mt-1 font-semibold text-[#0F172A]">
                      {personal?.dateOfBirth ? formatDate(personal.dateOfBirth, i18n.language) : '—'}
                    </div>
                  </div>
                  <div className="rounded-2xl border border-neutral-200/70 bg-[#F8FAFC] p-3">
                    <div className="flex items-center gap-1.5 text-[11px] text-neutral-500">
                      <User className="h-3.5 w-3.5 shrink-0" />
                      <span>{t('intro.gender')}</span>
                    </div>
                    <div className="mt-1 font-semibold text-[#0F172A]">
                      {t(`genders.${personal?.gender ?? 'NONE'}`)}
                    </div>
                  </div>
                </div>
              </div>

              {accountSummary && (
                <div className="space-y-2 border-t border-neutral-100 pt-3">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-neutral-400">
                    {t('intro.contactGroup')}
                  </div>
                  <div className="space-y-2">
                    <div className="rounded-2xl border border-neutral-200/70 bg-[#F8FAFC] p-3 space-y-1">
                      <div className="flex flex-wrap items-center justify-between gap-1.5">
                        <span className="inline-flex items-center gap-1.5 text-[11px] text-neutral-500">
                          <Mail className="h-3.5 w-3.5 text-[#16422C]" />
                          {t('intro.email')}
                        </span>
                        {accountSummary.emailVerified ? (
                          <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[10.5px] font-bold text-emerald-700">
                            <CheckCircle2 className="h-3 w-3" /> {t('intro.verified')}
                          </span>
                        ) : (
                          <span className="rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[10.5px] font-bold text-amber-800">
                            {t('intro.unverified')}
                          </span>
                        )}
                      </div>
                      <div className="break-all font-semibold text-[#0F172A]">{accountSummary.email || '—'}</div>
                    </div>

                    <div className="rounded-2xl border border-neutral-200/70 bg-[#F8FAFC] p-3 space-y-1">
                      <div className="flex flex-wrap items-center justify-between gap-1.5">
                        <span className="inline-flex items-center gap-1.5 text-[11px] text-neutral-500">
                          <Phone className="h-3.5 w-3.5 text-[#0E4F7E]" />
                          {t('intro.phone')}
                        </span>
                        {accountSummary.phoneVerified ? (
                          <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[10.5px] font-bold text-emerald-700">
                            <CheckCircle2 className="h-3 w-3" /> {t('intro.verified')}
                          </span>
                        ) : (
                          <span className="rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[10.5px] font-bold text-amber-800">
                            {t('intro.unverified')}
                          </span>
                        )}
                      </div>
                      <div className="break-words font-semibold text-[#0F172A]">
                        {accountSummary.phone || (
                          <span className="font-normal text-neutral-400">{t('intro.notUpdated')}</span>
                        )}
                      </div>
                    </div>

                    {accountSummary.kycStatus && (
                      <div className="flex items-center justify-between gap-2 rounded-2xl border border-neutral-200/70 bg-[#F8FAFC] px-3 py-2.5">
                        <span className="inline-flex items-center gap-1.5 text-[11px] text-neutral-600">
                          <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-violet-700" />
                          {t('intro.kycTitle')}
                        </span>
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10.5px] font-bold ${
                            accountSummary.kycStatus === 'VERIFIED'
                              ? 'border border-emerald-200 bg-emerald-50 text-emerald-700'
                              : accountSummary.kycStatus === 'PENDING'
                                ? 'border border-amber-200 bg-amber-50 text-amber-800'
                                : 'bg-white border border-neutral-200 text-neutral-600'
                          }`}
                        >
                          {accountSummary.kycStatus === 'VERIFIED'
                            ? t('intro.kycVerified')
                            : accountSummary.kycStatus === 'PENDING'
                              ? t('intro.kycPending')
                              : t('intro.kycUnverified')}
                        </span>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {accountSummary && (
                <div className="space-y-2 border-t border-neutral-100 pt-3">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-neutral-400">
                    {t('intro.activityGroup')}
                  </div>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    {accountSummary.roles.length > 0 && (
                      <div className="rounded-2xl border border-neutral-200/70 bg-[#F8FAFC] p-3">
                        <div className="flex items-center gap-1.5 text-[11px] text-neutral-500">
                          <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
                          <span>{t('intro.roles')}</span>
                        </div>
                        <div className="mt-1 font-semibold text-[#0F172A]">
                          {accountSummary.roles
                            .map((code) => tMain(`common.roles.${code}`, { defaultValue: code }))
                            .join(', ')}
                        </div>
                      </div>
                    )}
                    <div className="rounded-2xl border border-neutral-200/70 bg-[#F8FAFC] p-3">
                      <div className="flex items-center gap-1.5 text-[11px] text-neutral-500">
                        <Clock3 className="h-3.5 w-3.5 shrink-0" />
                        <span>{t('intro.lastLogin')}</span>
                      </div>
                      <div className="mt-1 font-semibold text-[#0F172A]">
                        {formatDateTime(accountSummary.lastLoginAt, i18n.language)}
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {onToggleEdit ? (
                <div className="border-t border-neutral-100 pt-3 space-y-2">
                  {!isEditing ? (
                    <button
                      type="button"
                      onClick={onToggleEdit}
                      className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-[#16422C]/25 bg-[#F4F8F4] px-3 py-2 text-xs font-semibold text-[#16422C] hover:bg-[#E7F7D4] transition cursor-pointer"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                      {t('actions.editAndVerify')}
                    </button>
                  ) : (
                    <p className="text-[11px] leading-relaxed text-neutral-500">{t('intro.inlineEditHint')}</p>
                  )}
                </div>
              ) : (
                <p className="border-t border-neutral-100 pt-3 text-[11px] leading-relaxed text-neutral-500">
                  {t('intro.privacyFooter')}
                </p>
              )}
            </div>
          )}
        </aside>

        <section className="space-y-4 lg:col-span-8">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-[22px] border border-neutral-200/90 bg-white px-5 py-3.5 shadow-xs">
            <h2 className="text-sm font-bold text-[#0F172A]">{t('posts.title')} ({totalPosts})</h2>
            <button type="button" onClick={onOpenCommunity} className="text-xs font-semibold text-[#16422C] hover:underline">{t('actions.openCommunity')}</button>
          </div>

          {postsError && (
            <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-800">
              <span>{postsError}</span>
              <button type="button" onClick={onRetryPosts} className="inline-flex items-center gap-1 rounded-full bg-white px-3 py-1 font-semibold text-rose-800 border border-rose-200">
                <RefreshCw className="h-3.5 w-3.5" /> {t('actions.retry')}
              </button>
            </div>
          )}

          {loadingPosts && posts.length === 0 ? (
            <div className="rounded-[24px] border border-neutral-200 bg-white p-6 text-center text-xs text-neutral-500">{t('posts.loading')}</div>
          ) : posts.length === 0 ? (
            <div className="rounded-[24px] border border-dashed border-neutral-300 bg-white p-8 text-center space-y-3">
              <p className="text-sm text-neutral-600">{isOwner ? t('posts.emptyOwner') : t('posts.emptyVisitor')}</p>
              <button type="button" onClick={onOpenCommunity} className="rounded-full bg-[#16422C] px-4 py-2 text-xs font-semibold text-white">{t('actions.openCommunity')}</button>
            </div>
          ) : (
            <div className="space-y-4">
              {posts.map((post) => {
                const reactions = post.likeCount + post.loveCount + post.fireCount + post.hahaCount + post.wowCount + post.sadCount + post.angryCount;
                const ownerOnly = isOwner && post.status !== 'APPROVED';
                return (
                  <article key={post.id} className="rounded-[24px] border border-neutral-200/90 bg-white p-5 shadow-xs space-y-3">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-sm font-bold text-[#0F172A] break-words">{post.authorName}</p>
                        <p className="text-[11px] text-neutral-500">
                          {formatDate(post.publishedAt ?? post.createdAt, i18n.language)} · {t(`sports.${post.sportCode}`, { defaultValue: post.sportCode })} · {t(`posts.types.${post.postType}`, { defaultValue: post.postType })}
                        </p>
                      </div>
                      {ownerOnly && (
                        <span className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2.5 py-1 text-[11px] font-semibold text-amber-900">
                          <Lock className="h-3 w-3" /> {t('privateBadge')} · {t(`posts.statuses.${post.status}`, { defaultValue: post.status })}
                        </span>
                      )}
                    </div>
                    {post.title && <h3 className="text-base font-bold text-[#0F172A] break-words">{post.title}</h3>}
                    <p className="whitespace-pre-wrap break-words text-sm leading-relaxed text-neutral-700">{post.body}</p>
                    {post.mediaUrls.length > 0 && (
                      <div className={`grid gap-2 ${post.mediaUrls.length === 1 ? 'grid-cols-1' : 'grid-cols-2'}`}>
                        {post.mediaUrls.map((url, idx) => (
                          <img key={`${post.id}-${idx}`} src={url} alt={post.title ?? post.authorName}
                            onError={(e) => { e.currentTarget.style.display = 'none'; }}
                            className="max-h-72 w-full rounded-xl object-cover border border-neutral-100" />
                        ))}
                      </div>
                    )}
                    <div className="flex flex-wrap items-center gap-4 border-t border-neutral-100 pt-2.5 text-xs text-neutral-500 tabular-nums">
                      <span className="inline-flex items-center gap-1"><Heart className="h-3.5 w-3.5 text-[#16422C]" /> {t('posts.reactionsCount', { count: reactions })}</span>
                      <span className="inline-flex items-center gap-1"><MessageSquare className="h-3.5 w-3.5 text-neutral-500" /> {t('posts.commentsCount', { count: post.commentCount })}</span>
                    </div>
                  </article>
                );
              })}
              {nextCursor && (
                <div className="text-center">
                  <button type="button" disabled={loadingPosts} onClick={onLoadMore}
                    className="rounded-full border border-[#16422C]/25 bg-white px-5 py-2 text-xs font-semibold text-[#16422C] hover:bg-[#F4F8F4] disabled:opacity-50">
                    {loadingPosts ? t('actions.loadingMore') : t('actions.loadMore')}
                  </button>
                </div>
              )}
            </div>
          )}
        </section>
      </div>

      {editorOpen && isOwner && createPortal(
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs" role="dialog" aria-modal="true" aria-labelledby="social-profile-editor-title">
          <form ref={dialogRef} tabIndex={-1} onSubmit={(e) => void handleSubmit(e)} className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-[28px] bg-white p-6 shadow-xl space-y-4 text-xs" noValidate>
            <div className="flex items-center justify-between gap-2 border-b border-neutral-100 pb-3">
              <h2 id="social-profile-editor-title" className="text-base font-bold text-[#16422C]">{t('editor.title')}</h2>
              <button type="button" disabled={isBusySave} onClick={() => setEditorOpen(false)} aria-label={t('actions.close')} className="rounded-lg p-1.5 text-neutral-500 hover:bg-neutral-100"><X className="h-4 w-4" /></button>
            </div>
            <p className="rounded-xl bg-[#F4F8F4] px-3 py-2 text-[11.5px] text-[#16422C]">{t('editor.publicNote')}</p>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="block space-y-1"><span className="font-semibold text-neutral-700">{t('editor.firstName')} *</span>
                <input type="text" required maxLength={80} value={draft.firstName} onChange={(e) => setDraft((p) => ({ ...p, firstName: e.target.value }))} className="w-full rounded-xl border border-neutral-200 px-3 py-2 text-sm" />
              </label>
              <label className="block space-y-1"><span className="font-semibold text-neutral-700">{t('editor.lastName')} *</span>
                <input type="text" required maxLength={80} value={draft.lastName} onChange={(e) => setDraft((p) => ({ ...p, lastName: e.target.value }))} className="w-full rounded-xl border border-neutral-200 px-3 py-2 text-sm" />
              </label>
            </div>
            <label className="block space-y-1">
              <span className="flex justify-between font-semibold text-neutral-700"><span>{t('editor.bio')}</span><span className="tabular-nums text-neutral-400">{(draft.bio ?? '').length}/300</span></span>
              <textarea rows={3} maxLength={300} placeholder={t('editor.bioPlaceholder')} value={draft.bio ?? ''} onChange={(e) => setDraft((p) => ({ ...p, bio: e.target.value }))} className="w-full rounded-xl border border-neutral-200 px-3 py-2 text-sm" />
            </label>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="block space-y-1"><span className="font-semibold text-neutral-700">{t('editor.city')}</span>
                <input type="text" maxLength={80} placeholder={t('editor.cityPlaceholder')} value={draft.city ?? ''} onChange={(e) => setDraft((p) => ({ ...p, city: e.target.value }))} className="w-full rounded-xl border border-neutral-200 px-3 py-2 text-sm" />
              </label>
              <label className="block space-y-1"><span className="font-semibold text-neutral-700">{t('editor.hometown')}</span>
                <input type="text" maxLength={80} placeholder={t('editor.hometownPlaceholder')} value={draft.hometown ?? ''} onChange={(e) => setDraft((p) => ({ ...p, hometown: e.target.value }))} className="w-full rounded-xl border border-neutral-200 px-3 py-2 text-sm" />
              </label>
            </div>
            <label className="block space-y-1"><span className="font-semibold text-neutral-700">{t('editor.website')}</span>
              <input type="url" maxLength={255} placeholder={t('editor.websitePlaceholder')} value={draft.website ?? ''} onChange={(e) => setDraft((p) => ({ ...p, website: e.target.value }))} className="w-full rounded-xl border border-neutral-200 px-3 py-2 text-sm" />
            </label>
            <div className="space-y-1.5">
              <span className="block font-semibold text-neutral-700">{t('editor.favoriteSportsHint', { count: draft.favoriteSports.length })}</span>
              <div className="flex flex-wrap gap-1.5">
                {SPORT_CODES.map((code) => {
                  const active = draft.favoriteSports.includes(code);
                  const blocked = !active && draft.favoriteSports.length >= 8;
                  return (
                    <button key={code} type="button" disabled={blocked} aria-pressed={active} onClick={() => toggleSport(code)}
                      className={`rounded-full px-3 py-1.5 text-xs font-semibold transition ${active ? 'bg-[#16422C] text-white' : 'border border-neutral-200 bg-[#F8FAFC] text-neutral-700 disabled:opacity-40'}`}>
                      {t(`sports.${code}`)}
                    </button>
                  );
                })}
              </div>
            </div>
            <div className="space-y-3 rounded-2xl border border-amber-200/80 bg-amber-50/40 p-3.5">
              <p className="font-semibold text-amber-950">{t('editor.privateNote')}</p>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <label className="block space-y-1"><span className="font-semibold text-neutral-700">{t('editor.dateOfBirth')}</span>
                  <input type="date" value={draft.dateOfBirth ?? ''} onChange={(e) => setDraft((p) => ({ ...p, dateOfBirth: e.target.value }))} className="w-full rounded-xl border border-neutral-200 bg-white px-3 py-2 text-sm" />
                </label>
                <label className="block space-y-1"><span className="font-semibold text-neutral-700">{t('editor.gender')}</span>
                  <select value={draft.gender ?? ''} onChange={(e) => setDraft((p) => ({ ...p, gender: (e.target.value || null) as ProfileGender | null }))} className="w-full rounded-xl border border-neutral-200 bg-white px-3 py-2 text-sm">
                    <option value="">{t('genders.NONE')}</option>
                    {GENDERS.map((g) => <option key={g} value={g}>{t(`genders.${g}`)}</option>)}
                  </select>
                </label>
              </div>
              <p className="text-[11px] text-neutral-600">{t('editor.accountSettingsNote')}</p>
            </div>
            {formError && <p role="alert" className="text-xs font-medium text-rose-700">{formError}</p>}
            <div className="flex justify-end gap-2 pt-1">
              <button type="button" disabled={isBusySave} onClick={() => setEditorOpen(false)} className="rounded-full border border-neutral-200 px-4 py-2 font-semibold text-neutral-700">{t('actions.cancel')}</button>
              <button type="submit" disabled={isBusySave} className="rounded-full bg-[#16422C] px-5 py-2 font-semibold text-white disabled:opacity-50">{isBusySave ? t('actions.saving') : t('actions.save')}</button>
            </div>
          </form>
        </div>,
        document.body,
      )}
    </div>
  );
}
