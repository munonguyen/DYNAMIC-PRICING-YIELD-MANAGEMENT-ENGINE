import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Linking,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import '@/i18n/socialProfile';
import type {
  PersonalUserProfile,
  ProfileGender,
  ProfileMediaKind,
  ProfilePost,
  PublicUserProfile,
  UpdateSocialProfile,
} from '@/types/socialProfile';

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
  onSave: (value: UpdateSocialProfile) => Promise<void>;
  onPickMedia: (kind: ProfileMediaKind) => void;
  onRemoveMedia: (kind: ProfileMediaKind) => Promise<void>;
  onLoadMore: () => void;
  onRetryPosts: () => void;
  onOpenCommunity: () => void;
}

const SPORT_CODES = [
  'FOOTBALL', 'BADMINTON', 'TENNIS', 'PICKLEBALL', 'BASKETBALL',
  'VOLLEYBALL', 'SWIMMING', 'TABLE_TENNIS', 'RUNNING', 'OTHER',
] as const;
const GENDERS: Array<ProfileGender | null> = [null, 'MALE', 'FEMALE', 'OTHER', 'PREFER_NOT_TO_SAY'];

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

export function UserSocialProfileView(props: Props) {
  const {
    profile, personal, posts, nextCursor, totalPosts, loadingPosts, postsError,
    saving, busyMedia, error, onSave, onPickMedia, onRemoveMedia, onLoadMore, onRetryPosts, onOpenCommunity,
  } = props;
  const { t, i18n } = useTranslation('socialProfile');
  const isOwner = personal !== null && personal.id === profile.id;
  const submitLockRef = useRef(false);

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

  const handleSave = async () => {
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

  const safeWebsite = safeHttpUrl(profile.website);
  const showCover = Boolean(profile.coverUrl && !coverBroken);
  const showAvatar = Boolean(profile.avatarUrl && !avatarBroken);
  const hasPublicIntro = Boolean(profile.city || profile.hometown || safeWebsite || profile.favoriteSports.length > 0);
  const isBusySave = saving || localSaving;

  return (
    <View style={s.root}>
      <View style={s.card}>
        <View style={s.coverWrap}>
          {showCover ? (
            <Image source={{ uri: profile.coverUrl! }} resizeMode="cover" onError={() => setCoverBroken(true)} style={s.coverImg} />
          ) : null}
          {isOwner ? (
            <View style={s.coverActions}>
              <Pressable accessibilityRole="button" disabled={busyMedia !== null} onPress={() => { setMediaError(null); onPickMedia('COVER'); }} style={[s.pillLight, busyMedia !== null && s.dim]}>
                <Ionicons name="camera-outline" size={14} color="#16422C" />
                <Text style={s.pillLightText}>{busyMedia === 'COVER' ? t('actions.uploading') : t('actions.changeCover')}</Text>
              </Pressable>
              {profile.coverUrl ? (
                <Pressable accessibilityRole="button" accessibilityLabel={t('actions.removeCover')} disabled={busyMedia !== null} onPress={() => void handleRemove('COVER')} style={[s.iconDark, busyMedia !== null && s.dim]}>
                  <Ionicons name="trash-outline" size={14} color="#FFFFFF" />
                </Pressable>
              ) : null}
            </View>
          ) : null}
        </View>

        <View style={s.headerBody}>
          <View style={s.avatarRow}>
            <View style={s.avatarOuter}>
              {showAvatar ? (
                <Image source={{ uri: profile.avatarUrl! }} resizeMode="cover" onError={() => setAvatarBroken(true)} style={s.avatarImg} />
              ) : <Text style={s.avatarInitials}>{getInitials(profile.fullName, profile.username)}</Text>}
            </View>
            {isOwner ? (
              <View style={s.avatarActions}>
                <Pressable accessibilityRole="button" accessibilityLabel={t('actions.changeAvatar')} disabled={busyMedia !== null} onPress={() => { setMediaError(null); onPickMedia('AVATAR'); }} style={[s.iconCircle, busyMedia !== null && s.dim]}>
                  {busyMedia === 'AVATAR' ? <ActivityIndicator size="small" color="#16422C" /> : <Ionicons name="camera-outline" size={16} color="#16422C" />}
                </Pressable>
                {profile.avatarUrl ? (
                  <Pressable accessibilityRole="button" accessibilityLabel={t('actions.removeAvatar')} disabled={busyMedia !== null} onPress={() => void handleRemove('AVATAR')} style={[s.iconCircle, busyMedia !== null && s.dim]}>
                    <Ionicons name="trash-outline" size={16} color="#DC2626" />
                  </Pressable>
                ) : null}
              </View>
            ) : null}
          </View>

          <Text style={s.fullName}>{profile.fullName || profile.username}</Text>
          <Text style={s.username}>@{profile.username}</Text>
          <View style={s.metaRow}>
            {profile.joinedAt ? <Text style={s.muted}>{t('memberSince', { date: formatDate(profile.joinedAt, i18n.language) })}</Text> : null}
            <Text style={s.postStat}>{t('postsCount', { count: profile.publishedPostCount })}</Text>
          </View>
          <Text style={profile.bio?.trim() ? s.bio : s.muted}>{profile.bio?.trim() || t('intro.bioEmpty')}</Text>

          <View style={s.ctaRow}>
            {isOwner ? (
              <Pressable accessibilityRole="button" onPress={openEditor} style={s.btnForest}>
                <Ionicons name="create-outline" size={15} color="#FFFFFF" />
                <Text style={s.btnForestText}>{t('actions.editProfile')}</Text>
              </Pressable>
            ) : null}
            <Pressable accessibilityRole="button" onPress={onOpenCommunity} style={s.btnOutline}>
              <Ionicons name="megaphone-outline" size={15} color="#16422C" />
              <Text style={s.btnOutlineText}>{t('actions.openCommunity')}</Text>
            </Pressable>
          </View>

          {mediaError || error ? <Text accessibilityRole="alert" style={s.errorBox}>{mediaError || error}</Text> : null}
        </View>
      </View>

      <View style={s.sectionCard}>
        <Text style={s.sectionTitle}>{t('intro.title')}</Text>
        {!hasPublicIntro ? <Text style={s.muted}>{t('intro.empty')}</Text> : (
          <View style={s.infoList}>
            {profile.city ? <View style={s.infoRow}><Ionicons name="location-outline" size={16} color="#16422C" /><Text style={s.infoText}>{t('intro.city')}: {profile.city}</Text></View> : null}
            {profile.hometown ? <View style={s.infoRow}><Ionicons name="home-outline" size={16} color="#16422C" /><Text style={s.infoText}>{t('intro.hometown')}: {profile.hometown}</Text></View> : null}
            {safeWebsite ? (
              <Pressable accessibilityRole="link" onPress={() => void Linking.openURL(safeWebsite).catch(() => {})} style={s.infoRow}>
                <Ionicons name="globe-outline" size={16} color="#16422C" />
                <Text style={s.linkText}>{safeWebsite}</Text>
              </Pressable>
            ) : null}
            {profile.favoriteSports.length > 0 ? (
              <View style={s.chipsWrap}>
                {profile.favoriteSports.map((code) => (
                  <View key={code} style={s.sportChip}><Text style={s.sportChipText}>{t(`sports.${code}`, { defaultValue: code })}</Text></View>
                ))}
              </View>
            ) : null}
          </View>
        )}
        {isOwner && personal ? (
          <View style={s.privateBox}>
            <View style={s.rowBetween}>
              <Text style={s.privateTitle}>{t('intro.privateSectionTitle')}</Text>
              <View style={s.privatePill}><Ionicons name="lock-closed-outline" size={11} color="#92400E" /><Text style={s.privatePillText}>{t('privateBadge')}</Text></View>
            </View>
            <Text style={s.infoText}>{t('intro.dateOfBirth')}: {personal.dateOfBirth || '—'}</Text>
            <Text style={s.infoText}>{t('intro.gender')}: {t(`genders.${personal.gender ?? 'NONE'}`)}</Text>
            <Text style={s.hintText}>{t('intro.privacyFooter')}</Text>
          </View>
        ) : null}
      </View>

      <View style={s.sectionCard}>
        <View style={s.rowBetween}>
          <Text style={s.sectionTitle}>{t('posts.title')} ({totalPosts})</Text>
          <Pressable accessibilityRole="button" onPress={onOpenCommunity}><Text style={s.linkText}>{t('actions.openCommunity')}</Text></Pressable>
        </View>
        {postsError ? (
          <View style={s.errorBanner}>
            <Text accessibilityRole="alert" style={s.errorText}>{postsError}</Text>
            <Pressable accessibilityRole="button" onPress={onRetryPosts} style={s.retryBtn}><Text style={s.retryText}>{t('actions.retry')}</Text></Pressable>
          </View>
        ) : null}
        {loadingPosts && posts.length === 0 ? (
          <View style={s.centerPad}><ActivityIndicator color="#16422C" /><Text style={s.muted}>{t('posts.loading')}</Text></View>
        ) : posts.length === 0 ? (
          <View style={s.centerPad}>
            <Text style={s.muted}>{isOwner ? t('posts.emptyOwner') : t('posts.emptyVisitor')}</Text>
            <Pressable accessibilityRole="button" onPress={onOpenCommunity} style={s.btnForest}><Text style={s.btnForestText}>{t('actions.openCommunity')}</Text></Pressable>
          </View>
        ) : (
          <View style={s.postList}>
            {posts.map((post) => {
              const reactions = post.likeCount + post.loveCount + post.fireCount + post.hahaCount + post.wowCount + post.sadCount + post.angryCount;
              const ownerOnly = isOwner && post.status !== 'APPROVED';
              return (
                <View key={post.id} style={s.postCard}>
                  <Text style={s.postAuthor}>{post.authorName}</Text>
                  <Text style={s.muted}>{formatDate(post.publishedAt ?? post.createdAt, i18n.language)} · {t(`sports.${post.sportCode}`, { defaultValue: post.sportCode })} · {t(`posts.types.${post.postType}`, { defaultValue: post.postType })}</Text>
                  {ownerOnly ? <View style={s.privatePill}><Ionicons name="lock-closed-outline" size={11} color="#92400E" /><Text style={s.privatePillText}>{t('privateBadge')} · {t(`posts.statuses.${post.status}`, { defaultValue: post.status })}</Text></View> : null}
                  {post.title ? <Text style={s.postTitle}>{post.title}</Text> : null}
                  <Text style={s.postBody}>{post.body}</Text>
                  {post.mediaUrls.map((uri, idx) => <Image key={`${post.id}-${idx}`} source={{ uri }} resizeMode="cover" style={s.postImg} />)}
                  <View style={s.statsRow}>
                    <Text style={s.muted}>{t('posts.reactionsCount', { count: reactions })}</Text>
                    <Text style={s.muted}>·</Text>
                    <Text style={s.muted}>{t('posts.commentsCount', { count: post.commentCount })}</Text>
                  </View>
                </View>
              );
            })}
            {nextCursor ? (
              <Pressable accessibilityRole="button" disabled={loadingPosts} onPress={onLoadMore} style={[s.btnOutline, loadingPosts && s.dim]}>
                <Text style={s.btnOutlineText}>{loadingPosts ? t('actions.loadingMore') : t('actions.loadMore')}</Text>
              </Pressable>
            ) : null}
          </View>
        )}
      </View>

      <Modal visible={editorOpen && isOwner} animationType="slide" transparent onRequestClose={() => { if (!isBusySave) setEditorOpen(false); }}>
        <KeyboardAvoidingView style={s.modalOverlay} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <View style={s.modalSheet}>
            <View style={s.rowBetween}>
              <Text style={s.modalTitle}>{t('editor.title')}</Text>
              <Pressable accessibilityRole="button" accessibilityLabel={t('actions.close')} disabled={isBusySave} onPress={() => setEditorOpen(false)} style={s.iconCircle}>
                <Ionicons name="close-outline" size={18} color="#0F172A" />
              </Pressable>
            </View>
            <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={s.modalScroll}>
              <Text style={s.publicNote}>{t('editor.publicNote')}</Text>
              <Text style={s.label}>{t('editor.firstName')} *</Text>
              <TextInput accessibilityLabel={t('editor.firstName')} value={draft.firstName} onChangeText={(v) => setDraft((p) => ({ ...p, firstName: v }))} maxLength={80} style={s.input} />
              <Text style={s.label}>{t('editor.lastName')} *</Text>
              <TextInput accessibilityLabel={t('editor.lastName')} value={draft.lastName} onChangeText={(v) => setDraft((p) => ({ ...p, lastName: v }))} maxLength={80} style={s.input} />
              <Text style={s.label}>{t('editor.bio')} ({(draft.bio ?? '').length}/300)</Text>
              <TextInput accessibilityLabel={t('editor.bio')} value={draft.bio ?? ''} onChangeText={(v) => setDraft((p) => ({ ...p, bio: v }))} maxLength={300} multiline placeholder={t('editor.bioPlaceholder')} style={[s.input, s.textarea]} />
              <Text style={s.label}>{t('editor.city')}</Text>
              <TextInput accessibilityLabel={t('editor.city')} value={draft.city ?? ''} onChangeText={(v) => setDraft((p) => ({ ...p, city: v }))} maxLength={80} placeholder={t('editor.cityPlaceholder')} style={s.input} />
              <Text style={s.label}>{t('editor.hometown')}</Text>
              <TextInput accessibilityLabel={t('editor.hometown')} value={draft.hometown ?? ''} onChangeText={(v) => setDraft((p) => ({ ...p, hometown: v }))} maxLength={80} placeholder={t('editor.hometownPlaceholder')} style={s.input} />
              <Text style={s.label}>{t('editor.website')}</Text>
              <TextInput accessibilityLabel={t('editor.website')} value={draft.website ?? ''} onChangeText={(v) => setDraft((p) => ({ ...p, website: v }))} maxLength={255} autoCapitalize="none" keyboardType="url" placeholder={t('editor.websitePlaceholder')} style={s.input} />
              <Text style={s.label}>{t('editor.favoriteSportsHint', { count: draft.favoriteSports.length })}</Text>
              <View style={s.chipsWrap}>
                {SPORT_CODES.map((code) => {
                  const active = draft.favoriteSports.includes(code);
                  const blocked = !active && draft.favoriteSports.length >= 8;
                  return (
                    <Pressable key={code} accessibilityRole="button" disabled={blocked} onPress={() => toggleSport(code)} style={[s.chipBtn, active && s.chipBtnActive, blocked && s.dim]}>
                      <Text style={[s.chipBtnText, active && s.chipBtnTextActive]}>{t(`sports.${code}`)}</Text>
                    </Pressable>
                  );
                })}
              </View>
              <View style={s.privateBox}>
                <Text style={s.privateTitle}>{t('editor.privateNote')}</Text>
                <Text style={s.label}>{t('editor.dateOfBirth')}</Text>
                <TextInput accessibilityLabel={t('editor.dateOfBirth')} value={draft.dateOfBirth ?? ''} onChangeText={(v) => setDraft((p) => ({ ...p, dateOfBirth: v }))} maxLength={10} placeholder={t('editor.dateOfBirthPlaceholder')} style={s.input} />
                <Text style={s.label}>{t('editor.gender')}</Text>
                <View style={s.chipsWrap}>
                  {GENDERS.map((g) => {
                    const active = draft.gender === g;
                    return (
                      <Pressable key={g ?? 'NONE'} accessibilityRole="button" onPress={() => setDraft((p) => ({ ...p, gender: g }))} style={[s.chipBtn, active && s.chipBtnActive]}>
                        <Text style={[s.chipBtnText, active && s.chipBtnTextActive]}>{t(`genders.${g ?? 'NONE'}`)}</Text>
                      </Pressable>
                    );
                  })}
                </View>
                <Text style={s.hintText}>{t('editor.accountSettingsNote')}</Text>
              </View>
              {formError ? <Text accessibilityRole="alert" style={s.errorBox}>{formError}</Text> : null}
              <View style={s.ctaRow}>
                <Pressable accessibilityRole="button" disabled={isBusySave} onPress={() => setEditorOpen(false)} style={s.btnOutline}><Text style={s.btnOutlineText}>{t('actions.cancel')}</Text></Pressable>
                <Pressable accessibilityRole="button" disabled={isBusySave} onPress={() => void handleSave()} style={[s.btnForest, isBusySave && s.dim]}><Text style={s.btnForestText}>{isBusySave ? t('actions.saving') : t('actions.save')}</Text></Pressable>
              </View>
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </View>
  );
}

const s = StyleSheet.create({
  root: { gap: 14 },
  card: { borderRadius: 24, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E2E8F0', overflow: 'hidden' },
  coverWrap: { height: 156, backgroundColor: '#16422C', position: 'relative' },
  coverImg: { width: '100%', height: '100%' },
  coverActions: { position: 'absolute', right: 12, bottom: 12, flexDirection: 'row', gap: 8 },
  pillLight: { flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: '#FFFFFF', paddingHorizontal: 12, paddingVertical: 7, borderRadius: 999 },
  pillLightText: { fontSize: 12, fontWeight: '600', color: '#16422C' },
  iconDark: { width: 32, height: 32, borderRadius: 16, backgroundColor: 'rgba(15,23,42,0.75)', alignItems: 'center', justifyContent: 'center' },
  headerBody: { paddingHorizontal: 16, paddingBottom: 18, gap: 8 },
  avatarRow: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', marginTop: -42 },
  avatarOuter: { width: 88, height: 88, borderRadius: 44, borderWidth: 4, borderColor: '#FFFFFF', backgroundColor: '#16422C', alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  avatarImg: { width: '100%', height: '100%' },
  avatarInitials: { fontSize: 26, fontWeight: '700', color: '#E7F7D4' },
  avatarActions: { flexDirection: 'row', gap: 8 },
  iconCircle: { width: 36, height: 36, borderRadius: 18, borderWidth: 1, borderColor: '#E2E8F0', backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center' },
  fullName: { fontSize: 20, fontWeight: '700', color: '#0F172A' },
  username: { fontSize: 13, fontWeight: '500', color: '#64748B' },
  metaRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, alignItems: 'center' },
  postStat: { fontSize: 12, fontWeight: '700', color: '#16422C' },
  bio: { fontSize: 14, lineHeight: 20, color: '#334155' },
  muted: { fontSize: 12, color: '#64748B' },
  ctaRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 4 },
  btnForest: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: '#16422C', paddingHorizontal: 16, paddingVertical: 10, borderRadius: 999 },
  btnForestText: { fontSize: 13, fontWeight: '600', color: '#FFFFFF' },
  btnOutline: { flexDirection: 'row', alignItems: 'center', gap: 6, borderWidth: 1, borderColor: '#BFD5C7', backgroundColor: '#F4F8F4', paddingHorizontal: 14, paddingVertical: 10, borderRadius: 999 },
  btnOutlineText: { fontSize: 13, fontWeight: '600', color: '#16422C' },
  sectionCard: { borderRadius: 22, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E2E8F0', padding: 16, gap: 12 },
  sectionTitle: { fontSize: 15, fontWeight: '700', color: '#0F172A' },
  infoList: { gap: 8 },
  infoRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  infoText: { fontSize: 13, color: '#334155', flexShrink: 1 },
  linkText: { fontSize: 13, fontWeight: '600', color: '#16422C', textDecorationLine: 'underline', flexShrink: 1 },
  chipsWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  sportChip: { backgroundColor: '#F4F8F4', paddingHorizontal: 10, paddingVertical: 5, borderRadius: 999 },
  sportChipText: { fontSize: 11, fontWeight: '600', color: '#16422C' },
  privateBox: { borderTopWidth: 1, borderTopColor: '#F1F5F9', paddingTop: 10, gap: 6 },
  privateTitle: { fontSize: 13, fontWeight: '700', color: '#0F172A' },
  privatePill: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', gap: 4, backgroundColor: '#FEF3C7', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999 },
  privatePillText: { fontSize: 11, fontWeight: '600', color: '#92400E' },
  hintText: { fontSize: 11, lineHeight: 16, color: '#64748B' },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  postList: { gap: 12 },
  postCard: { borderRadius: 16, borderWidth: 1, borderColor: '#E2E8F0', backgroundColor: '#F8FAFC', padding: 14, gap: 6 },
  postAuthor: { fontSize: 14, fontWeight: '700', color: '#0F172A' },
  postTitle: { fontSize: 15, fontWeight: '700', color: '#0F172A' },
  postBody: { fontSize: 13, lineHeight: 19, color: '#334155' },
  postImg: { width: '100%', height: 200, borderRadius: 12, backgroundColor: '#E2E8F0' },
  statsRow: { flexDirection: 'row', gap: 8, paddingTop: 4 },
  centerPad: { alignItems: 'center', gap: 10, paddingVertical: 18 },
  errorBox: { fontSize: 12, color: '#DC2626', backgroundColor: '#FEF2F2', padding: 10, borderRadius: 12 },
  errorBanner: { gap: 8, backgroundColor: '#FEF2F2', padding: 12, borderRadius: 14 },
  errorText: { fontSize: 12, color: '#DC2626' },
  retryBtn: { alignSelf: 'flex-start', backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#FECACA', paddingHorizontal: 12, paddingVertical: 6, borderRadius: 999 },
  retryText: { fontSize: 12, fontWeight: '600', color: '#DC2626' },
  modalOverlay: { flex: 1, backgroundColor: 'rgba(15,23,42,0.5)', justifyContent: 'flex-end' },
  modalSheet: { maxHeight: '90%', backgroundColor: '#FFFFFF', borderTopLeftRadius: 24, borderTopRightRadius: 24, paddingHorizontal: 18, paddingTop: 16, paddingBottom: 24, gap: 12 },
  modalTitle: { fontSize: 17, fontWeight: '700', color: '#16422C' },
  modalScroll: { gap: 10, paddingBottom: 20 },
  publicNote: { fontSize: 12, color: '#16422C', backgroundColor: '#F4F8F4', padding: 10, borderRadius: 12 },
  label: { fontSize: 12, fontWeight: '600', color: '#334155', marginTop: 4 },
  input: { borderWidth: 1, borderColor: '#CBD5E1', borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10, fontSize: 14, color: '#0F172A', backgroundColor: '#FFFFFF' },
  textarea: { minHeight: 84, textAlignVertical: 'top' },
  chipBtn: { borderWidth: 1, borderColor: '#CBD5E1', borderRadius: 999, paddingHorizontal: 12, paddingVertical: 6, backgroundColor: '#F8FAFC' },
  chipBtnActive: { borderColor: '#16422C', backgroundColor: '#16422C' },
  chipBtnText: { fontSize: 12, fontWeight: '600', color: '#334155' },
  chipBtnTextActive: { color: '#FFFFFF' },
  dim: { opacity: 0.5 },
});
